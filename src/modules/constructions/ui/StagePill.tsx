import { useState } from 'preact/hooks';
import type { Construction } from '../content-schema.ts';
import type { CardItem, StageChange } from '../engine/cards-lesson.ts';
import ls from './lesson.module.css';
import s from './cards.module.css';
import { ASK, cardStageText } from './card-stage-texts.ts';

/** Имя конструкции для плашки: как в учебниках (ADR-0025), иначе короткое русское. */
export const shortTitle = (c: Construction) => c.name ?? c.title.split(':')[0]?.trim() ?? c.title;

/** Плашка над карточкой: конструкция · этап; ⓘ — что делать (макет). */
export function StagePill({ item }: { item: CardItem }) {
  const [open, setOpen] = useState(false);
  const st = cardStageText(item.stage);
  return (
    <div>
      <button
        type="button"
        class={s['pill']}
        data-testid="stage-pill"
        aria-expanded={open}
        onClick={() => setOpen((x) => !x)}
      >
        <span>
          {shortTitle(item.construction)} ·{' '}
          <b>
            этап {st.n}: {st.short}
          </b>
          {item.retry ? ' · ещё раз' : ''}
        </span>
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          role="img"
          aria-label="Что делать на этом этапе"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v6M12 7.5v.5" />
        </svg>
      </button>
      {open && (
        <p class={s['explain']} data-testid="stage-explain">
          {item.stage >= 4
            ? `${st.what} Сейчас: ${ASK[item.direction].ask.toLowerCase()}.`
            : st.what}
        </p>
      )}
    </div>
  );
}

/** Экран «Новый этап»: этап пройден — что дальше. */
export function NewStage({ change, onNext }: { change: StageChange; onNext: () => void }) {
  const next = cardStageText(change.to);
  return (
    <section class={ls['card']} data-testid="new-stage">
      <p class={ls['meta']}>{shortTitle(change.construction)}</p>
      <h2>
        {change.to === 5 ? 'Конструкция выучена!' : `Этап ${next.n}: ${next.name.toLowerCase()}`}
      </h2>
      <p>{next.what}</p>
      <button
        type="button"
        class={`${ls['primary']} ${ls['big']}`}
        data-testid="stage-next"
        onClick={onNext}
      >
        Дальше
      </button>
    </section>
  );
}
