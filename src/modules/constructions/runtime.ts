import type { Attempt, LexiconEntry, ModuleContext } from '@core/api';
import type { LessonInput, LessonMode, Planned } from './engine/lesson.ts';
import { levelOf, type MechanicId } from './engine/mechanics.ts';
import type { ConstructionsPack } from './engine/pack.ts';
import { variantRef } from './engine/pack.ts';
import type { QueueItem } from './engine/words.ts';

/**
 * Связка модуля с ядром (ADR-0004): всё живое — только через ctx.
 * Здесь нет решений методики — они в engine/.
 */

export const MODULE_ID = 'constructions';

export const packOf = (ctx: ModuleContext) => ctx.core.content.get<ConstructionsPack>(MODULE_ID);

/** Слова пользователя для слотов: существительные и глаголы, без повторов. */
export async function loadUserWords(ctx: ModuleContext): Promise<QueueItem[]> {
  const nouns = await ctx.core.lexicon.find({ slotTag: 'noun_phrase' });
  const verbs = await ctx.core.lexicon.find({ slotTag: 'verb_phrase' });
  const byId = new Map<string, LexiconEntry>([...nouns, ...verbs].map((i) => [i.id, i]));
  return [...byId.values()];
}

/** Смещение местного часового пояса, мин (для «разных дней» этапа 3). */
export const tzOffsetMin = (ctx: ModuleContext) =>
  -new Date(ctx.services.clock.now()).getTimezoneOffset();

export async function loadHistory(ctx: ModuleContext): Promise<Attempt[]> {
  return ctx.core.journal.history({ moduleId: MODULE_ID });
}

/** Всё для плана занятия. Вызывать после sessions.start — случайность берётся из зерна занятия. */
export async function lessonInput(
  ctx: ModuleContext,
  mode: LessonMode,
  focus?: string,
): Promise<LessonInput> {
  const history = await loadHistory(ctx);
  const due = await ctx.core.scheduler.due();
  return {
    pack: packOf(ctx).data,
    history,
    userWords: await loadUserWords(ctx),
    due: new Set(due.map((k) => k.itemRef).filter((r) => r.startsWith(`${MODULE_ID}:`))),
    mode,
    random: ctx.core.sessions.random('lesson'),
    seen: new Set(history.map((a) => a.promptKey)),
    tzOffsetMin: tzOffsetMin(ctx),
    ...(focus ? { focus } : {}),
  };
}

export interface Outcome {
  mechanic: MechanicId | 'know-test';
  result: 'correct' | 'wrong' | 'skipped';
  checkedBy: 'auto' | 'self';
  /** Время до начала ответа (C-91): до «Сказал», первой плитки или первой буквы. */
  responseMs: number;
  answer: string | null;
  shownAt: number;
}

/** Единственный способ записать результат — журнал ядра (правило 4). */
export async function recordOutcome(ctx: ModuleContext, p: Planned, o: Outcome): Promise<Attempt> {
  const { attempt } = await ctx.core.journal.record({
    moduleId: MODULE_ID,
    mechanicId: o.mechanic,
    level: o.mechanic === 'know-test' ? 3 : levelOf(o.mechanic, p.stage.stage),
    itemRef: variantRef(p.variant.id),
    lexiconRefs: p.task.lexiconRefs,
    modifiers: p.task.modifiers,
    expected: p.task.en,
    promptKey: p.task.promptKey,
    answer: o.answer,
    result: o.result,
    checkedBy: o.checkedBy,
    responseMs: Math.max(0, Math.round(o.responseMs)),
    shownAt: o.shownAt,
  });
  return attempt;
}
