import type { CardStageInfo } from './cards-progress.ts';

/**
 * Статус конструкции по уровню, который учит пользователь (M-07, C-101, ADR-0025).
 * Не хранится: вычисляется из уровня конструкции, её этапа и выбранного уровня.
 */
export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'] as const;
export type Level = (typeof LEVELS)[number];

export type Status = 'now' | 'keep' | 'debt' | 'later';

export const STATUS_LABEL: Record<Status, string> = {
  now: 'учить',
  keep: 'поддерживать',
  debt: 'долг',
  later: 'позже',
};

const rank = (l: string) => {
  const i = (LEVELS as readonly string[]).indexOf(l);
  return i < 0 ? 0 : i;
};

export function statusOf(
  cefr: string,
  info: Pick<CardStageInfo, 'stage' | 'refresh'>,
  learning: Level,
): Status {
  const learned = info.stage === 5 && !info.refresh;
  if (rank(cefr) > rank(learning)) return 'later';
  if (learned) return 'keep';
  return rank(cefr) < rank(learning) ? 'debt' : 'now';
}
