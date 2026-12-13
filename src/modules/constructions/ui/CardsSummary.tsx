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
  /** «Ещё порцию» (ADR-0025); нет — кнопки нет. */
  onMore?: (() => void) | undefined;
  onFinish: () => void;
  finishLabel?: string;
}) {
  const r = cardsResult(props.answers);
  return (
    <section class={s['card']} data-testid="summary">
      <h2>Порция готова</h2>
      <p class={s['hint']} data-testid="summary-counts">
        Карточек: {r.total} · знаю: {r.known} · не знаю: {r.unknown}
      </p>
      <p>
        Время до ответа (медиана): <b>{seconds(r.medianMs)}</b>
      </p>
      {r.unknown > 0 && <p class={s['hint']}>«Не знаю» вернутся в повторении раньше.</p>}
      {props.changes.map((c) => (
        <p key={`${c.construction.id}-${c.to}`} data-testid="summary-stage">
          {c.construction.name ?? c.construction.title}:{' '}
          {c.to === 5 ? 'выучена' : `теперь этап ${c.to} — ${cardStageText(c.to).short}`}
        </p>
      ))}
      <div class={s['row']}>
        {props.onMore && (
          <button type="button" class={s['primary']} data-testid="more" onClick={props.onMore}>
            Ещё порцию
          </button>
        )}
        <button type="button" class={s['btn']} data-testid="finish" onClick={props.onFinish}>
          {props.finishLabel ?? 'Закончить'}
        </button>
      </div>
    </section>
  );
}
