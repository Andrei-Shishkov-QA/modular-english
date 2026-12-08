import type { Random } from '@ports/random';
import type { Modifier, Subject, Variant } from '../content-schema.ts';
import { assemble, modifierSets, type Assembled, type Grammar } from './assemble.ts';
import type { Filler, NounFiller, VerbFiller } from './fillers.ts';

/**
 * Генератор заданий (C-41, C-72): случайность — только из Random с зерном сессии,
 * поэтому занятие воспроизводится по зерну. Внутри занятия фраза не повторяется никогда;
 * среди всей истории — по возможности (сначала ищется фраза, которой ещё не было).
 */

export interface Pools {
  subjects: readonly Subject[];
  nouns: readonly NounFiller[];
  verbs: readonly VerbFiller[];
}

export interface Task extends Assembled {
  variantId: string;
  modifiers: Modifier[];
  /** Какие слова и словосочетания подставлены — в журнал (lexiconRefs, ADR-0003). */
  lexiconRefs: string[];
  /** Фраза новая для пользователя (C-47). */
  isNew: boolean;
  /** Чем заполнены слоты — для мутации (та же фраза без модификаторов). */
  fillers: Record<string, Filler>;
}

export interface GeneratorOptions {
  grammar: Grammar;
  pools: Pools;
  random: Random;
  /** Была ли фраза раньше (из журнала: core.journal.seen). */
  seenBefore?: (promptKey: string) => boolean;
  /** Сколько раз пробовать найти новую фразу, прежде чем согласиться на виденную. */
  tries?: number;
}

/** Для одного задания: свои слова (очередь слов по этапу) и наборы модификаторов (этап). */
export interface NextOptions {
  pools?: Pools;
  modifierSets?: readonly Modifier[][];
}

/**
 * Вопрос от первого лица звучит естественно не везде: «Can I…?», «Do I need…?» — да,
 * «Am I ready?», «Did I want…?» — нет (проверка естественности, v0.1.1).
 */
const I_QUESTION_VERBS = new Set(['can', 'could', 'should', 'may', 'might', 'need']);

export function iQuestionOk(v: Variant): boolean {
  return v.pattern.some((p) => 'verb' in p && p.finite && I_QUESTION_VERBS.has(p.verb));
}

function pickFillers(
  v: Variant,
  pools: Pools,
  random: Random,
  mods: readonly Modifier[],
): Record<string, Filler> | null {
  const out: Record<string, Filler> = {};
  const noI = mods.includes('q') && !iQuestionOk(v);
  for (const [slot, spec] of Object.entries(v.slots)) {
    if (spec.type === 'subject') {
      const allowed = (
        spec.only ? pools.subjects.filter((s) => spec.only?.includes(s.id)) : pools.subjects
      ).filter((s) => !(noI && s.id === 'i'));
      if (allowed.length === 0) return null;
      out[slot] = { kind: 'subject', subject: random.pick(allowed) };
    } else {
      const pool: readonly Filler[] = spec.type === 'noun_phrase' ? pools.nouns : pools.verbs;
      if (pool.length === 0) return null;
      out[slot] = random.pick(pool);
    }
  }
  return out;
}

export function createGenerator(opts: GeneratorOptions) {
  const { grammar, pools, random } = opts;
  const tries = opts.tries ?? 60;
  const inSession = new Set<string>();

  function candidate(v: Variant, o: NextOptions): Task | null {
    const modifiers = random.pick(o.modifierSets ?? modifierSets(v.modifiers));
    const fillers = pickFillers(v, o.pools ?? pools, random, modifiers);
    if (!fillers) return null;
    const built = assemble(v, fillers, modifiers, grammar);
    const lexiconRefs = Object.values(fillers).flatMap((f) =>
      f.kind === 'subject' ? [] : [f.ref],
    );
    const isNew = !(opts.seenBefore?.(built.promptKey) ?? false);
    return { ...built, variantId: v.id, modifiers, lexiconRefs, isNew, fillers };
  }

  return {
    /**
     * Следующее задание по разновидности. `null` — новых комбинаций в этом занятии не осталось
     * (слишком мало слов для слота): модуль переходит к другой разновидности.
     */
    next(v: Variant, o: NextOptions = {}): Task | null {
      let fallback: Task | null = null;
      for (let i = 0; i < tries; i++) {
        const t = candidate(v, o);
        if (!t) return null;
        if (inSession.has(t.promptKey)) continue;
        if (t.isNew) {
          inSession.add(t.promptKey);
          return t;
        }
        fallback ??= t;
      }
      if (fallback) inSession.add(fallback.promptKey);
      return fallback;
    },
    /** Сколько разных фраз уже было в этом занятии. */
    get used(): number {
      return inSession.size;
    },
  };
}
