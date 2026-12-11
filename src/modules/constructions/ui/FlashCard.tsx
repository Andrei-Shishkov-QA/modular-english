import { useEffect, useRef, useState } from 'preact/hooks';
import type { Clock } from '@ports/clock';
import type { CardItem } from '../engine/cards-lesson.ts';
import type { CardOutcome } from '../runtime.ts';
import type { Say } from './speak.ts';
import s from './cards.module.css';
import { ASK } from './card-stage-texts.ts';
import { usePress } from './press.ts';
import { SWIPE_PX, useSwipe, type Swipe } from './swipe.ts';

/**
 * Одна карточка (ADR-0023, макет «6. Карточки как в DuoCards»): сказал вслух → «Показать» →
 * «знаю / не знаю» кнопками или смахиванием. Время до ответа — до «Показать».
 * Ответ пишется сразу (onAnswer), следующая карточка — когда эта уехала (onGone).
 */

/** Сколько карточка уезжает, мс (как transition в cards.module.css) + запас. */
export const FLY_MS = 260;

const Play = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M8 5.5v13l11-6.5z" />
  </svg>
);

export function FlashCard(props: {
  item: CardItem;
  say: Say;
  clock: Clock;
  onAnswer: (o: CardOutcome) => void;
  onGone: () => void;
}) {
  const { item, clock, say } = props;
  const { card, direction } = item;
  const shown = useRef({ at: clock.now(), mono: clock.monotonic() });
  const [revealMs, setRevealMs] = useState<number | null>(null);
  const [leaving, setLeaving] = useState<Swipe | null>(null);
  const gone = useRef(false);
  const cancel = useRef<() => void>(() => {});

  useEffect(() => {
    if (direction === 'listen') say(card.en);
    return () => cancel.current();
  }, []);

  const finish = () => {
    if (gone.current) return;
    gone.current = true;
    cancel.current();
    props.onGone();
  };

  const decide = (how: Swipe) => {
    if (leaving || revealMs === null) return;
    setLeaving(how);
    props.onAnswer({ known: how === 'know', responseMs: revealMs, shownAt: shown.current.at });
    cancel.current = clock.after(FLY_MS + 60, finish);
  };

  const reveal = () => {
    setRevealMs(clock.monotonic() - shown.current.mono);
    if (direction === 'ru-en') say(card.en);
  };

  const { dx, handlers } = useSwipe(revealMs !== null && leaving === null, decide);
  const revealed = revealMs !== null;
  const ask = ASK[direction];
  const tilt = leaving ? (leaving === 'know' ? 18 : -18) : dx / 20;
  const shift = leaving ? (leaving === 'know' ? '130vw' : '-130vw') : `${dx}px`;
  const knowAlpha = leaving === 'know' ? 1 : Math.max(0, Math.min(1, dx / SWIPE_PX));
  const dunnoAlpha = leaving === 'dunno' ? 1 : Math.max(0, Math.min(1, -dx / SWIPE_PX));

  const play = usePress(
    clock,
    () => say(card.en),
    () => say(card.en, true),
  );
  const en = (big: boolean) => (
    <div class={s['line']}>
      <p class={big ? s['front'] : s['back']} lang="en" data-testid="card-en">
        {card.en}
      </p>
      <button
        type="button"
        class={s['play']}
        aria-label="Послушать (долго — медленно)"
        data-testid="play"
        {...play}
      >
        <Play size={18} />
      </button>
    </div>
  );
  const ru = (big: boolean) => (
    <p class={big ? s['front'] : s['back']} data-testid="card-ru">
      {card.ru}
    </p>
  );

  return (
    <section class={s['wrap']} data-testid="flashcard" data-direction={direction}>
      <div
        class={`${s['face']} ${leaving ? s['leaving'] : ''} ${dx !== 0 ? s['dragging'] : ''}`}
        style={{ transform: `translateX(${shift}) rotate(${tilt}deg)` }}
        data-testid="card-face"
        data-leaving={leaving ?? undefined}
        onTransitionEnd={() => leaving && finish()}
        {...handlers}
      >
        <span class={`${s['stamp']} ${s['stampOk']}`} style={{ opacity: knowAlpha }}>
          ЗНАЮ
        </span>
        <span class={`${s['stamp']} ${s['stampBad']}`} style={{ opacity: dunnoAlpha }}>
          НЕ ЗНАЮ
        </span>
        <p class={s['ask']}>{ask.ask}</p>
        {direction === 'listen' && !revealed && (
          <>
            <button
              type="button"
              class={s['listen']}
              aria-label="Послушать ещё раз (долго — медленно)"
              data-testid="listen-again"
              {...play}
            >
              <Play size={48} />
            </button>
            <p class={s['ask']}>Нажми — ещё раз · держи — медленно</p>
          </>
        )}
        {direction === 'en-ru' && en(true)}
        {direction === 'ru-en' && ru(true)}
        {revealed && (
          <>
            {direction === 'listen' && en(true)}
            <hr class={s['rule']} />
            {direction === 'ru-en' ? en(false) : ru(false)}
          </>
        )}
      </div>

      {revealed ? (
        <div class={s['controls']}>
          <p class={s['tip']}>← смахни влево — не знаю · вправо — знаю →</p>
          <div class={s['pair']}>
            <button
              type="button"
              class={s['dunno']}
              data-testid="dunno"
              disabled={leaving !== null}
              onClick={() => decide('dunno')}
            >
              ✕ Не знаю
            </button>
            <button
              type="button"
              class={s['know']}
              data-testid="know"
              disabled={leaving !== null}
              onClick={() => decide('know')}
            >
              ✓ Знаю
            </button>
          </div>
        </div>
      ) : (
        <div class={s['controls']}>
          <p class={s['tip']}>{ask.say}</p>
          <button type="button" class={s['reveal']} data-testid="reveal" onClick={reveal}>
            {ask.show}
          </button>
        </div>
      )}
    </section>
  );
}
