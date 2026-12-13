import type { ComponentChildren } from 'preact';
import type { Construction } from '../content-schema.ts';
import { needToPass, type CardStageInfo } from '../engine/cards-progress.ts';
import { CARDS } from '../engine/thresholds.ts';
import type { Status } from '../engine/status.ts';
import { cxName, cxSub, StatusDot } from './CxList.tsx';
import s from './v3.ts';

/**
 * Карточка конструкции v0.3 (ADR-0025, прототип): назад и значки в одну строку, название,
 * строка по-русски, «Теория» (свёрнута), «Заниматься», практика — 4 этапа с прогрессом.
 */
const refreshNeed = Math.ceil(CARDS.REFRESH_COUNT * CARDS.PASS_SHARE);
const STAGES = ['1. На слух', '2. Перевод на русский', '3. На английский', '4. Вперемешку'];

export function CxCard(props: {
  construction: Construction;
  status: Status;
  locked: boolean;
  prevTitle?: string | undefined;
  info: CardStageInfo | null;
  cards: number;
  onBack: () => void;
  onStudy?: (() => void) | undefined;
  onKnowIt?: (() => void) | undefined;
  /** «Теория» (Theory.tsx). */
  children?: ComponentChildren;
}) {
  const c = props.construction;
  const info = props.info;
  const need = needToPass(props.cards);
  const stage = info?.stage ?? 0;

  const right = (i: number) => {
    const n = i + 1;
    if (!info) return '';
    if (info.refresh && n === info.stage) {
      return `повтор: ${info.refresh.known} / ${refreshNeed}`;
    }
    if (n < stage || (info.refresh && n < info.refresh.resume)) return '✓';
    if (n === stage) return `${info.known} / ${need}`;
    return 'закрыт';
  };

  return (
    <section data-testid="construction-card" data-locked={props.locked}>
      <div class={s['top']}>
        <button type="button" class={s['link']} data-testid="card-back" onClick={props.onBack}>
          ‹ Конструкции
        </button>
        <span class={s['badges']}>
          <span class={`${s['lv']} ${s['lvInline']}`}>{c.cefr}</span>
          <StatusDot status={props.status} />
        </span>
      </div>
      <h2 class={s['title']}>{cxName(c)}</h2>
      <p class={s['muted']}>{cxSub(c)}</p>

      {props.children}

      {props.locked && (
        <p class={s['muted']} data-testid="card-locked">
          Пока закрыта.
          {props.prevTitle ? ` Откроется после этапа 1 у «${props.prevTitle}».` : ''} Теорию читать
          можно уже сейчас.
        </p>
      )}
      {props.cards === 0 && (
        <p class={s['muted']} data-testid="card-note">
          Карточки для этой конструкции ещё готовятся.
        </p>
      )}
      {!props.locked && props.onStudy && (
        <button type="button" class={s['cta']} data-testid="study" onClick={props.onStudy}>
          Заниматься
        </button>
      )}

      {info && (
        <>
          <p class={s['label']}>Практика</p>
          <div class={s['stages']} data-testid="card-stages">
            {STAGES.map((name, i) => {
              const here = !props.locked && i + 1 === stage;
              const share = here
                ? (info.refresh ? info.refresh.known / refreshNeed : info.known / need) * 100
                : 0;
              return (
                <div
                  key={name}
                  class={`${s['stageRow']} ${here ? s['here'] : ''} ${i + 1 > stage ? s['off'] : ''}`}
                >
                  <div class={s['stageTop']}>
                    <span>{name}</span>
                    <span class={s['muted']}>{right(i)}</span>
                  </div>
                  {here && (
                    <div class={s['track']} aria-hidden="true">
                      <span style={{ width: `${Math.min(100, Math.round(share))}%` }} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {stage === 5 && (
            <p class={s['muted']}>Выучена — карточки приходят на повтор раз в несколько дней.</p>
          )}
        </>
      )}
      {props.onKnowIt && (
        <button
          type="button"
          class={`${s['link']} ${s['center']}`}
          data-testid="know-it"
          onClick={props.onKnowIt}
        >
          Я это знаю (тест)
        </button>
      )}
    </section>
  );
}
