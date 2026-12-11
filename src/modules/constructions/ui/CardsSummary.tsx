import type { Attempt } from '@core/api';
import { cardsResult } from '../engine/cards-know.ts';
import type { StageChange } from '../engine/cards-lesson.ts';
import { seconds } from '../engine/summary.ts';
import s from './lesson.module.css';
import { cardStageText } from './card-stage-texts.ts';

/** Итог занятия на карточках: сколько, «знаю / не знаю», время до «Показать», новые этапы. */
export function CardsSummary(props: {
  answers: readonly Attempt[];
  changes: readonly StageChange[];
  timeUp: boolean;
  onExtend: () => void;
  onFinish: () => void;
}) {
  const r = cardsResult(props.answers);
  return (
    <section class={s['card']} data-testid="summary">
      <h2>Итог занятия</h2>
      <p class={s['hint']} data-testid="summary-counts">
        Карточек: {r.total} · знаю: {r.known} · не знаю: {r.unknown}
      </p>
      <p>
        Время до ответа (медиана): <b>{seconds(r.medianMs)}</b>
      </p>
      {props.changes.map((c) => (
        <p key={`${c.construction.id}-${c.to}`} data-testid="summary-stage">
          {c.construction.title}:{' '}
          {c.to === 5 ? 'выучена' : `теперь этап ${c.to} — ${cardStageText(c.to).short}`}
        </p>
      ))}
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
