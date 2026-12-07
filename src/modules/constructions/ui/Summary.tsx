import type { Attempt } from '@core/api';
import type { Planned } from '../engine/lesson.ts';
import { lessonResult, seconds } from '../engine/summary.ts';
import s from './lesson.module.css';

export interface Done {
  planned: Planned;
  attempt: Attempt;
}

/** Итог занятия (C-47): время до ответа по конструкциям и «собрал N новых фраз». */
export function Summary(props: {
  done: readonly Done[];
  timeUp: boolean;
  onExtend: () => void;
  onFinish: () => void;
}) {
  const r = lessonResult(
    props.done.map((d) => ({
      constructionId: d.planned.construction.id,
      title: d.planned.construction.title,
      isNew: d.planned.task.isNew,
      attempt: d.attempt,
    })),
  );
  return (
    <section class={s['card']} data-testid="summary">
      <h2>Итог занятия</h2>
      <p class={s['hint']} data-testid="summary-new">
        Собрал {r.newPhrases} новых фраз
      </p>
      <p data-testid="summary-counts">
        Заданий: {r.tasks} · верно: {r.correct}
      </p>
      <p>
        Время до ответа (медиана): <b>{seconds(r.medianMs)}</b> · цель — 3 с
      </p>
      {r.byConstruction.length > 0 && (
        <table data-testid="summary-table">
          <thead>
            <tr>
              <th align="left">Конструкция</th>
              <th>Верно</th>
              <th>Время</th>
            </tr>
          </thead>
          <tbody>
            {r.byConstruction.map((c) => (
              <tr key={c.constructionId}>
                <td>{c.title}</td>
                <td align="center">
                  {c.correct}/{c.tasks}
                </td>
                <td align="center" class={(c.medianMs ?? Infinity) <= 3000 ? s['ok'] : ''}>
                  {seconds(c.medianMs)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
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
