import type { Rating } from '../knowledge/fsrs';

/**
 * Правило «результат + время до ответа → оценка FSRS» (ADR-0003, открытый вопрос → ADR-0010).
 * Цель MVP — ответ за ≤3 секунды (шаг 7 дорожной карты), поэтому скорость влияет на оценку:
 *
 * | Результат            | Время         | Оценка      |
 * |----------------------|---------------|-------------|
 * | ✗ ошибка / пропуск   | любое         | 1 Again     |
 * | ✓ верно              | > 3 с         | 2 Hard      |
 * | ✓ верно              | 1,5 – 3 с     | 3 Good      |
 * | ✓ верно              | ≤ 1,5 с       | 4 Easy      |
 */
export const TARGET_MS = 3000;
export const FAST_MS = 1500;

export function rateAttempt(result: 'correct' | 'wrong' | 'skipped', responseMs: number): Rating {
  if (result !== 'correct') return 1;
  if (responseMs <= FAST_MS) return 4;
  if (responseMs <= TARGET_MS) return 3;
  return 2;
}
