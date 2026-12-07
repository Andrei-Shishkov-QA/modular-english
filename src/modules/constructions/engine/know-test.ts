import type { Random } from '@ports/random';
import type { Construction } from '../content-schema.ts';
import { createGenerator } from './generate.ts';
import type { Planned } from './lesson.ts';
import { liveVariants, type ConstructionsPack } from './pack.ts';
import { modifierSetsFor, type StageInfo } from './stages.ts';
import { T } from './thresholds.ts';
import { wordsFor, type QueueItem } from './words.ts';

/**
 * «Я это знаю» (ADR-0014 §5): 5 заданий вперемешку по всем разновидностям конструкции,
 * как на этапе 3 — перевод по подсказке, любые модификаторы, все слова.
 * Прошёл (≥80% и быстро) — конструкция сразу на этапе 3 (stages.knowTestBoosts).
 */

const AUTO: StageInfo = { stage: 3, step: null, attempts: 0, medianMs: null, goodDays: 0 };

export function knowTestTasks(input: {
  pack: ConstructionsPack;
  construction: Construction;
  userWords: readonly QueueItem[];
  random: Random;
  seen: ReadonlySet<string>;
}): Planned[] {
  const { pack, construction, random } = input;
  const gen = createGenerator({
    grammar: pack.grammar,
    pools: { subjects: pack.subjects, nouns: [], verbs: [] },
    random: random.fork('know-test'),
    seenBefore: (k) => input.seen.has(k),
  });
  const variants = liveVariants(construction);
  const out: Planned[] = [];
  for (let i = 0; out.length < T.KNOW_TEST_TASKS && i < T.KNOW_TEST_TASKS * 4; i++) {
    const variant = variants[i % variants.length];
    if (!variant) break;
    const { pools } = wordsFor({
      variant,
      stage: 3,
      subjects: pack.subjects,
      collocations: pack.collocations,
      userWords: input.userWords,
      attempts: [],
    });
    const task = gen.next(variant, {
      pools,
      modifierSets: modifierSetsFor(AUTO, variant.modifiers),
    });
    if (!task) continue;
    out.push({
      n: out.length,
      phase: 'main',
      construction,
      variant,
      stage: AUTO,
      mechanic: 'prompt',
      intro: false,
      retry: false,
      task,
      newWords: [],
    });
  }
  return random.shuffle(out);
}
