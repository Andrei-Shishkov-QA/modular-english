import type { Random } from '@ports/random';
import type { UnderstandFile, UStep, UStepId, UTask } from '../understand-schema.ts';
import type { AttemptLike } from './stages.ts';

/**
 * «Понять» (ADR-0024): какие задания показать и как идут шаги. Результат каждого
 * задания — в журнале попыток; здесь только чистые расчёты.
 */

/** Задание вместе с его группой: «что сделать» и «зачем». */
export interface UItem {
  task: UTask;
  do: string;
  why: string;
  groupTitle?: string | undefined;
}

export const understandRef = (cx: string, taskId: string) =>
  `constructions:understand:${cx.replace(/^cx\./, '')}:${taskId}`;
export const understandMechanic = (step: UStepId) => `understand-${step}`;
/** Вопросов за один заход в вопросник. */
export const QUIZ_SIZE = 10;

export const stepOf = (file: UnderstandFile, id: UStepId): UStep | undefined =>
  file.steps.find((s) => s.id === id);

export function itemsOf(step: UStep): UItem[] {
  return step.groups.flatMap((g) =>
    g.tasks.map((task) => ({ task, do: g.do, why: g.why, groupTitle: g.title })),
  );
}

/** Последний ответ на каждое задание: true — верно. */
export function latestResults(
  file: UnderstandFile,
  history: readonly AttemptLike[],
): Map<string, { ok: boolean; at: number }> {
  const prefix = understandRef(file.construction, '');
  const out = new Map<string, { ok: boolean; at: number }>();
  for (const a of history) {
    if (!a.itemRef.startsWith(prefix)) continue;
    out.set(a.itemRef.slice(prefix.length), { ok: a.result === 'correct', at: a.answeredAt });
  }
  return out;
}

/** Сводка шага для карточки конструкции: сколько заданий и сколько верно сейчас. */
export function stepSummary(step: UStep, latest: ReadonlyMap<string, { ok: boolean }>) {
  const items = itemsOf(step);
  return {
    total: items.length,
    done: items.filter((i) => latest.has(i.task.id)).length,
    ok: items.filter((i) => latest.get(i.task.id)?.ok).length,
  };
}

/**
 * Заход в вопросник: сначала то, на что ответил неверно, потом новые (по порядку — от простого
 * к сложному), потом «пора повторить» (FSRS), потом самые давние.
 */
export function quizPlan(input: {
  file: UnderstandFile;
  history: readonly AttemptLike[];
  due: ReadonlySet<string>;
  random: Random;
  size?: number;
}): UItem[] {
  const step = stepOf(input.file, 'quiz');
  if (!step) return [];
  const items = itemsOf(step);
  const latest = latestResults(input.file, input.history);
  const ref = (i: UItem) => understandRef(input.file.construction, i.task.id);
  const wrong = input.random.shuffle(items.filter((i) => latest.get(i.task.id)?.ok === false));
  const fresh = items.filter((i) => !latest.has(i.task.id));
  const due = items.filter((i) => latest.get(i.task.id)?.ok && input.due.has(ref(i)));
  const old = items
    .filter((i) => latest.get(i.task.id)?.ok && !input.due.has(ref(i)))
    .sort((a, b) => (latest.get(a.task.id)?.at ?? 0) - (latest.get(b.task.id)?.at ?? 0));
  return [...wrong, ...fresh, ...due, ...old].slice(0, input.size ?? QUIZ_SIZE);
}

/** Вариант-конструкция показывается её названием. */
export const optionLabel = (o: string, titles: ReadonlyMap<string, string>) =>
  o.startsWith('cx.') ? (titles.get(o) ?? o) : o;

/** Верно ли собрано: те же плашки в том же порядке. */
export const buildCorrect = (picked: readonly string[], answer: readonly string[]) =>
  picked.length === answer.length && picked.every((w, i) => w === answer[i]);

/** Отмечено ровно то, что подходит. */
export const multiCorrect = (picked: ReadonlySet<number>, oks: readonly boolean[]) =>
  oks.every((ok, i) => ok === picked.has(i));
