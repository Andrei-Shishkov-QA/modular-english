import type { LessonMode } from '../engine/lesson.ts';
import s from './lesson.module.css';

/**
 * Начало: режим занятия (ADR-0014 §5) и «не могу говорить» — ответы плитками (§6).
 * Плитки — только у замороженного генератора (ADR-0023): без onTilesMode галочки нет.
 */
export function Start(props: {
  constructions: number;
  tilesMode?: boolean;
  onTilesMode?: (on: boolean) => void;
  onStart: (mode: LessonMode) => void;
}) {
  if (props.constructions === 0) {
    return (
      <p data-testid="no-content">Конструкций в пакете пока нет — контент R-01 ещё не подключён.</p>
    );
  }
  return (
    <section data-testid="start">
      <p>
        <button
          type="button"
          class={`${s['primary']} ${s['big']}`}
          data-testid="start-normal"
          onClick={() => props.onStart('normal')}
        >
          Занятие · 10 минут
        </button>
      </p>
      <div class={s['row']}>
        <button
          type="button"
          class={s['btn']}
          data-testid="start-short"
          onClick={() => props.onStart('short')}
        >
          Короткое · 5 минут
        </button>
        <button
          type="button"
          class={s['btn']}
          data-testid="start-review"
          onClick={() => props.onStart('review')}
        >
          Только повторение
        </button>
      </div>
      {props.onTilesMode && (
        <p>
          <label>
            <input
              type="checkbox"
              data-testid="tiles-mode"
              checked={props.tilesMode ?? false}
              onChange={(e) => props.onTilesMode?.((e.target as HTMLInputElement).checked)}
            />{' '}
            Не могу говорить — отвечать плитками
          </label>
        </p>
      )}
    </section>
  );
}
