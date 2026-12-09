import type { Random } from '@ports/random';
import type { Construction, Variant } from '../content-schema.ts';
import { createGenerator, type Pools, type Task } from './generate.ts';
import { mechanicFor, type MechanicId } from './mechanics.ts';
import {
  inProgress,
  nextToIntroduce,
  overview,
  MAX_IN_PROGRESS,
  type ConstructionProgress,
} from './overview.ts';
import { liveVariants, variantRef, type ConstructionsPack } from './pack.ts';
import { modifierSetsFor, type AttemptLike, type StageInfo } from './stages.ts';
import { LESSON } from './thresholds.ts';
import { wordsFor, type QueueItem } from './words.ts';

/**
 * Занятие (ADR-0014 §4, C-48): разогрев по FSRS → основной блок (2–3 конструкции,
 * сначала блоками, потом вперемешку) → новое (≤1). Ошибка → та же разновидность
 * через 2–3 задания с другим словом. Чистая логика: время и случайность приходят снаружи.
 */

export type LessonMode = 'normal' | 'short' | 'review';
export type Phase = 'warmup' | 'main' | 'new';

export interface LessonInput {
  pack: ConstructionsPack;
  /** История попыток модуля по времени (ctx.core.journal.history). */
  history: readonly AttemptLike[];
  userWords: readonly QueueItem[];
  /** Разновидности, которым пора на повторение по FSRS (itemRef). */
  due: ReadonlySet<string>;
  mode: LessonMode;
  random: Random;
  /** Фразы, которые уже были (promptKey) — для «новых фраз» (C-47). */
  seen: ReadonlySet<string>;
  tzOffsetMin?: number;
  /** Занятие на одну конструкцию (v0.2, карточка): только её разновидности, включая выученные. */
  focus?: string;
}

export interface Planned {
  n: number;
  phase: Phase;
  construction: Construction;
  variant: Variant;
  stage: StageInfo;
  mechanic: MechanicId;
  /** Знакомство: перед заданием показать объяснение и примеры. */
  intro: boolean;
  retry: boolean;
  task: Task;
  /** Новые слова порции (этап 2), которые есть в этом задании. */
  newWords: string[];
}

/** Порядок частей занятия по прошедшему времени: текущая, потом запасные. */
export function phaseOrder(mode: LessonMode, elapsedMs: number): Phase[] {
  // короткое: разогрев и итог; новое — только если повторять совсем нечего
  if (mode === 'short') return ['warmup', 'main', 'new'];
  const order: Phase[] =
    elapsedMs < LESSON.WARMUP_END_MS
      ? ['warmup', 'main', 'new']
      : elapsedMs < LESSON.MAIN_END_MS
        ? ['main', 'new', 'warmup']
        : ['new', 'main', 'warmup'];
  return mode === 'review' ? order.filter((p) => p !== 'new') : order;
}

const without = (pools: Pools, refs: readonly string[]): Pools => {
  const keep = <T extends { ref: string }>(xs: readonly T[]) => {
    const left = xs.filter((x) => !refs.includes(x.ref));
    return left.length > 0 ? left : xs;
  };
  return { subjects: pools.subjects, nouns: keep(pools.nouns), verbs: keep(pools.verbs) };
};

export function createLesson(input: LessonInput) {
  const { pack, mode, random } = input;
  const attempts: AttemptLike[] = [...input.history];
  let userWords = input.userWords;
  const pick = random.fork('lesson');
  const gen = createGenerator({
    grammar: pack.grammar,
    pools: { subjects: pack.subjects, nouns: [], verbs: [] },
    random: random.fork('gen'),
    seenBefore: (k) => input.seen.has(k),
  });
  let count = 0;
  let introduced = false;
  const turns = new Map<string, number>();
  const retries: { variantId: string; exclude: readonly string[]; at: number }[] = [];
  const progress = () => {
    const all = overview(pack.constructions, attempts, input.tzOffsetMin ?? 0);
    return input.focus ? all.filter((p) => p.construction.id === input.focus) : all;
  };

  const warmup = pick
    .shuffle(
      progress().flatMap((p) =>
        p.variants.filter((v) => v.info.stage >= 1 && input.due.has(variantRef(v.variantId))),
      ),
    )
    .map((v) => v.variantId);

  function plan(
    cp: ConstructionProgress,
    variant: Variant,
    phase: Phase,
    o: { intro?: boolean; retry?: boolean; exclude?: readonly string[] } = {},
  ): Planned | null {
    const info = cp.variants.find((v) => v.variantId === variant.id)?.info;
    if (!info) return null;
    const refs = new Set(liveVariants(cp.construction).map((v) => variantRef(v.id)));
    const words = wordsFor({
      variant,
      stage: info.stage === 0 ? 1 : info.stage,
      subjects: pack.subjects,
      collocations: pack.collocations,
      userWords,
      attempts: attempts.filter((a) => refs.has(a.itemRef)),
    });
    const pools = without(words.pools, o.exclude ?? []);
    const task = gen.next(variant, {
      pools,
      modifierSets: modifierSetsFor(info, variant.modifiers),
    });
    if (!task) return null;
    return {
      n: count,
      phase,
      construction: cp.construction,
      variant,
      stage: info,
      mechanic: o.intro ? 'tiles' : mechanicFor(info.stage, task.modifiers, count),
      intro: o.intro ?? false,
      retry: o.retry ?? false,
      task,
      newWords: task.lexiconRefs.filter((r) => words.learning.includes(r)),
    };
  }

  const variantOf = (cp: ConstructionProgress, id: string) =>
    cp.construction.variants.find((v) => v.id === id);

  function fromWarmup(list: ConstructionProgress[]): Planned | null {
    while (warmup.length > 0) {
      const id = warmup.shift() as string;
      const cp = list.find((p) => p.variants.some((v) => v.variantId === id));
      const v = cp && variantOf(cp, id);
      const planned = cp && v ? plan(cp, v, 'warmup') : null;
      if (planned) return planned;
    }
    return null;
  }

  function fromMain(list: ConstructionProgress[]): Planned | null {
    const order = new Map(pack.constructions.map((c, i) => [c.id, i]));
    const active = list
      .filter((p) => p.stage >= 1 && (p.stage <= 3 || input.focus !== undefined))
      .sort(
        (a, b) =>
          a.stage - b.stage ||
          (order.get(a.construction.id) ?? 0) - (order.get(b.construction.id) ?? 0),
      )
      .slice(0, LESSON.MAIN_CONSTRUCTIONS);
    const inBlock = active.find((p) => (turns.get(p.construction.id) ?? 0) < LESSON.BLOCK);
    const candidates = inBlock ? [inBlock] : pick.shuffle(active);
    for (const cp of candidates) {
      const started = cp.variants.filter((v) => v.info.stage >= 1);
      for (const vp of pick.shuffle(started)) {
        const v = variantOf(cp, vp.variantId);
        const planned = v ? plan(cp, v, 'main') : null;
        if (planned) return planned;
      }
    }
    return null;
  }

  function fromNew(list: ConstructionProgress[]): Planned | null {
    if (introduced) return null;
    const fresh = nextToIntroduce(list);
    const more =
      inProgress(list).length < MAX_IN_PROGRESS
        ? list.find((p) => p.stage >= 2 && p.variants.some((v) => v.info.stage === 0))
        : undefined;
    const cp = fresh ?? more;
    const vp = cp?.variants.find((v) => v.info.stage === 0);
    const v = cp && vp ? variantOf(cp, vp.variantId) : undefined;
    const planned = cp && v ? plan(cp, v, 'new', { intro: true }) : null;
    if (planned) introduced = true;
    return planned;
  }

  return {
    /** Следующее задание; null — делать больше нечего (занятие заканчивается итогом). */
    next(elapsedMs: number): Planned | null {
      const list = progress();
      const due = retries.findIndex((r) => r.at <= count);
      if (due >= 0) {
        const [r] = retries.splice(due, 1);
        const cp = list.find((p) => p.variants.some((v) => v.variantId === r?.variantId));
        const v = cp && r ? variantOf(cp, r.variantId) : undefined;
        const planned =
          cp && v && r ? plan(cp, v, 'main', { retry: true, exclude: r.exclude }) : null;
        if (planned) return planned;
      }
      for (const phase of phaseOrder(mode, elapsedMs)) {
        const planned =
          phase === 'warmup' ? fromWarmup(list) : phase === 'main' ? fromMain(list) : fromNew(list);
        if (planned) return planned;
      }
      return null;
    },

    /** Учесть записанную попытку: этапы и очередь слов пересчитываются сразу. */
    record(p: Planned, a: AttemptLike): void {
      attempts.push(a);
      count++;
      const id = p.construction.id;
      turns.set(id, (turns.get(id) ?? 0) + 1);
      if (a.result !== 'correct') {
        const [lo, hi] = LESSON.RETRY_AFTER;
        retries.push({
          variantId: p.variant.id,
          exclude: a.lexiconRefs,
          at: count + pick.int(lo, hi),
        });
      }
    },

    /** Слова пользователя изменились («Не подходит», C-82) — задание не засчитывается. */
    setUserWords(words: readonly QueueItem[]): void {
      userWords = words;
    },

    get tasks(): number {
      return count;
    },
  };
}

export type Lesson = ReturnType<typeof createLesson>;
