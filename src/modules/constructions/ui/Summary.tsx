import type { Attempt } from '@core/api';
import type { Planned } from '../engine/lesson.ts';
import { median } from '../engine/stages.ts';
import s from './lesson.module.css';

export interface Done {
  planned: Planned;
  attempt: Attempt;
}

const sec = (ms: number | null) => (ms === null ? '—' : `${(ms / 1000).toFixed(1)} с`);

/** Итог занятия (C-47): сколько заданий, время до ответа, новые фразы. Подробный экран — часть 3. */
export function Summary(props: {
  done: readonly Done[];
  timeUp: boolean;
  onExtend: () => void;
  onFinish: () => void;
}) {
  const { done } = props;
  const correct = done.filter((d) => d.attempt.result === 'correct');
  const fresh = done.filter((d) => d.planned.task.isNew).length;
  return (
    <section class={s['card']} data-testid="summary">
      <h2>Итог занятия</h2>
      <p data-testid="summary-counts">
        Заданий: {done.length} · верно: {correct.length}
      </p>
      <p>Время до ответа (медиана): {sec(median(correct.map((d) => d.attempt.responseMs)))}</p>
      <p data-testid="summary-new">Собрал новых фраз: {fresh}</p>
      <div class={s['row']}>
        {props.timeUp && (
          <button type="button" class={s['btn']} data-testid="extend" onClick={props.onExtend}>
            Ещё 3 минуты
          </button>
        )}
        <button type="button" class={s['primary']} data-testid="finish" onClick={props.onFinish}>
          Закончить
        </button>
      </div>
    </section>
  );
}
