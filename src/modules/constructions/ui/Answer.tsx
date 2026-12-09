import type { Outcome } from '../runtime.ts';
import s from './lesson.module.css';
import type { Say } from './speak.ts';

/** Ответ в задании: самопроверка после «Сказал» и показ эталона после ответа. */

export type Answered = Omit<Outcome, 'mechanic' | 'shownAt'>;

export function SelfCheck(props: { en: string; say: Say; onPick: (ok: boolean) => void }) {
  return (
    <div>
      <p class={s['answer']} data-testid="reference">
        {props.en}{' '}
        <button
          type="button"
          class={s['btn']}
          aria-label="Послушать"
          onClick={() => props.say(props.en)}
        >
          ▶
        </button>
      </p>
      <div class={s['row']}>
        <button
          type="button"
          class={s['primary']}
          data-testid="self-ok"
          onClick={() => props.onPick(true)}
        >
          ✓ Сказал так же
        </button>
        <button
          type="button"
          class={s['btn']}
          data-testid="self-bad"
          onClick={() => props.onPick(false)}
        >
          ✗ Ошибся
        </button>
      </div>
    </div>
  );
}

export function Reveal(props: {
  en: string;
  done: Answered;
  say: Say;
  onNext: () => void;
  /** Распознавание ошиблось — засчитать как верный (самопроверка). */
  onOverride?: () => void;
}) {
  const ok = props.done.result === 'correct';
  return (
    <div>
      <p class={ok ? s['ok'] : s['bad']} data-testid="verdict">
        {ok
          ? '✓ Верно'
          : `✗ ${props.done.checkedBy === 'auto' ? 'Услышал / ваш ответ' : 'Ваш ответ'}: ${props.done.answer ?? ''}`}
      </p>
      <p class={s['answer']} data-testid="reference">
        {props.en}{' '}
        <button
          type="button"
          class={s['btn']}
          aria-label="Послушать"
          onClick={() => props.say(props.en)}
        >
          ▶
        </button>
      </p>
      <button
        type="button"
        class={`${s['primary']} ${s['big']}`}
        data-testid="next"
        onClick={props.onNext}
      >
        Дальше
      </button>
      {props.onOverride && (
        <button type="button" class={s['btn']} data-testid="override" onClick={props.onOverride}>
          Я сказал верно — распознавание ошиблось
        </button>
      )}
    </div>
  );
}
