import type { Construction } from '../content-schema.ts';
import { liveVariants, variantRef } from './pack.ts';
import { knowTestBoosts, stageOf, type AttemptLike, type Stage, type StageInfo } from './stages.ts';

/**
 * Сводка по конструкциям (ADR-0014 §5): этап каждой разновидности, этап конструкции,
 * замки по порядку. Всё вычисляется из журнала и контента — ничего не хранится.
 */

export interface VariantProgress {
  variantId: string;
  info: StageInfo;
}

export interface ConstructionProgress {
  construction: Construction;
  /** Этап конструкции = наибольший этап её разновидностей («дошла до этапа 2»). */
  stage: Stage;
  variants: VariantProgress[];
  /** Закрыта: предыдущая ещё не дошла до этапа 2. Открыть можно тестом «Я это знаю». */
  locked: boolean;
}

/** Попытки сгруппировать по itemRef (журнал уже по времени — порядок сохраняется). */
export function byItem(attempts: readonly AttemptLike[]): Map<string, AttemptLike[]> {
  const out = new Map<string, AttemptLike[]>();
  for (const a of attempts) out.set(a.itemRef, [...(out.get(a.itemRef) ?? []), a]);
  return out;
}

export function overview(
  constructions: readonly Construction[],
  attempts: readonly AttemptLike[],
  tzOffsetMin = 0,
): ConstructionProgress[] {
  const items = byItem(attempts);
  const out: ConstructionProgress[] = [];
  let prevReached = true;
  for (const c of constructions) {
    const live = liveVariants(c);
    const mine = live.flatMap((v) => items.get(variantRef(v.id)) ?? []);
    const boosts = knowTestBoosts(mine);
    const variants = live.map((v) => ({
      variantId: v.id,
      info: stageOf(items.get(variantRef(v.id)) ?? [], {
        modifiers: v.modifiers,
        boosts,
        tzOffsetMin,
      }),
    }));
    const stage = variants.reduce<Stage>((m, v) => (v.info.stage > m ? v.info.stage : m), 0);
    out.push({ construction: c, stage, variants, locked: !prevReached && stage === 0 });
    prevReached = stage >= 2;
  }
  return out;
}

/** Конструкции «в работе» — этапы 1–2 (ADR-0014 §4: новое — только если их меньше трёх). */
export const inProgress = (list: readonly ConstructionProgress[]) =>
  list.filter((p) => p.stage === 1 || p.stage === 2);

export const MAX_IN_PROGRESS = 3;

/** Следующая конструкция для знакомства: первая открытая на этапе 0, если в работе меньше трёх. */
export function nextToIntroduce(
  list: readonly ConstructionProgress[],
): ConstructionProgress | null {
  if (inProgress(list).length >= MAX_IN_PROGRESS) return null;
  return list.find((p) => p.stage === 0 && !p.locked) ?? null;
}

export type FrequencyLabel = 'Ядро — учить первым' | 'Часто' | 'Можно позже';

export const FREQUENCY_LABEL: Record<Construction['frequency'], FrequencyLabel> = {
  core: 'Ядро — учить первым',
  common: 'Часто',
  later: 'Можно позже',
};
