import { median, type AttemptLike } from './stages.ts';

/**
 * Итог занятия (C-47): время до ответа по конструкциям и «собрал N новых фраз».
 * Новая фраза — та, которой не было в журнале до занятия (по отпечатку promptKey).
 */

export interface DoneLike {
  constructionId: string;
  title: string;
  isNew: boolean;
  attempt: Pick<AttemptLike, 'result' | 'responseMs'>;
}

export interface ConstructionResult {
  constructionId: string;
  title: string;
  tasks: number;
  correct: number;
  /** Медиана времени до ответа по верным, мс (null — верных не было). */
  medianMs: number | null;
}

export interface LessonResult {
  tasks: number;
  correct: number;
  medianMs: number | null;
  newPhrases: number;
  byConstruction: ConstructionResult[];
}

const ok = (d: DoneLike) => d.attempt.result === 'correct';
const medianOf = (xs: readonly DoneLike[]) =>
  median(xs.filter(ok).map((d) => d.attempt.responseMs));

export function lessonResult(done: readonly DoneLike[]): LessonResult {
  const groups = new Map<string, DoneLike[]>();
  for (const d of done) groups.set(d.constructionId, [...(groups.get(d.constructionId) ?? []), d]);
  return {
    tasks: done.length,
    correct: done.filter(ok).length,
    medianMs: medianOf(done),
    newPhrases: done.filter((d) => d.isNew).length,
    byConstruction: [...groups.values()].map((xs) => ({
      constructionId: xs[0]?.constructionId ?? '',
      title: xs[0]?.title ?? '',
      tasks: xs.length,
      correct: xs.filter(ok).length,
      medianMs: medianOf(xs),
    })),
  };
}

/** «2,4 с»; цель — ≤3 с (шаг 7). */
export function seconds(ms: number | null): string {
  return ms === null ? '—' : `${(ms / 1000).toFixed(1).replace('.', ',')} с`;
}
