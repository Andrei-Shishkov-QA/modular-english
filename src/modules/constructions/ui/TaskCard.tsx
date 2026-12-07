import { useMemo, useRef, useState } from 'preact/hooks';
import type { Clock } from '@ports/clock';
import type { Pos } from '@core/api';
import type { Random } from '@ports/random';
import type { Grammar } from '../engine/assemble.ts';
import type { Planned } from '../engine/lesson.ts';
import { baseSentence, frameOf, markersOf, tilesCorrect } from '../engine/mechanics.ts';
import { checkAnswer } from '../engine/normalize.ts';
import type { Outcome } from '../runtime.ts';
import s from './lesson.module.css';
import { NotFit } from './NotFit.tsx';
import type { Say } from './speak.ts';
import { Tiles } from './Tiles.tsx';

/**
 * Одно задание (ADR-0014 §6): вслух + «Сказал» → эталон → ✓/✗; печать — по желанию;
 * плитки — для знакомства и режима «не могу говорить». Время — до начала ответа.
 */

const TITLES = {
  tiles: 'Соберите фразу',
  slot: 'Подстановка: скажите фразу целиком',
  mutation: 'Перестройте фразу по метке',
  prompt: 'Скажите по-английски',
} as const;

type Answered = Omit<Outcome, 'mechanic' | 'shownAt'>;

export function TaskCard(props: {
  planned: Planned;
  grammar: Grammar;
  tilesMode: boolean;
  clock: Clock;
  random: Random;
  say: Say;
  /** id → английское слово: какие из подставленных слов — слова пользователя. */
  userWords: ReadonlyMap<string, string>;
  onAnswer: (o: Outcome) => void;
  onNotFit: (id: string, pos: Pos) => void;
}) {
  const { planned: p, clock } = props;
  const { task, variant } = p;
  const shown = useRef({ at: clock.now(), mono: clock.monotonic() });
  const started = useRef<number | null>(null);
  const [typed, setTyped] = useState('');
  const [done, setDone] = useState<Answered | null>(null);
  const [spoken, setSpoken] = useState<number | null>(null);
  const tiles = p.mechanic === 'tiles' || props.tilesMode;

  const mark = () => {
    started.current ??= clock.monotonic() - shown.current.mono;
    return started.current;
  };
  const finish = (a: Answered) => {
    setDone(a);
    props.say(task.en);
  };
  const submit = (o: Answered) =>
    props.onAnswer({ ...o, mechanic: p.mechanic, shownAt: shown.current.at });

  const mine = useMemo(
    () =>
      task.lexiconRefs.flatMap((id) => {
        const en = props.userWords.get(id);
        return en ? [{ id, en }] : [];
      }),
    [task],
  );

  const markers = markersOf(task.modifiers, props.grammar.modifiers);
  return (
    <section class={s['card']} data-testid="task" data-mechanic={p.mechanic}>
      <p class={s['meta']}>
        {p.construction.title} · этап {p.stage.stage} · {TITLES[p.mechanic]}
        {p.retry ? ' · ещё раз' : ''}
      </p>
      {p.mechanic === 'slot' && <p class={s['frame']}>{frameOf(variant)}</p>}
      {p.mechanic === 'mutation' ? (
        <p class={s['hint']} data-testid="prompt">
          {markers.map((m) => (
            <span key={m} class={s['marker']}>
              {m}
            </span>
          ))}
          {baseSentence(variant, task.fillers, props.grammar)}
        </p>
      ) : (
        <p class={s['hint']} data-testid="prompt">
          {task.hint}
        </p>
      )}
      {p.newWords.length > 0 && <p class={s['new']}>Новое слово в этой конструкции</p>}

      {done ? (
        <Reveal en={task.en} done={done} say={props.say} onNext={() => submit(done)} />
      ) : spoken !== null ? (
        <SelfCheck
          en={task.en}
          say={props.say}
          onPick={(ok) =>
            submit({
              result: ok ? 'correct' : 'wrong',
              checkedBy: 'self',
              responseMs: spoken,
              answer: null,
            })
          }
        />
      ) : tiles ? (
        <Tiles
          en={task.en}
          random={props.random}
          onFirst={mark}
          onDone={(picked) =>
            finish({
              result: tilesCorrect(picked, task.en) ? 'correct' : 'wrong',
              checkedBy: 'auto',
              responseMs: mark(),
              answer: picked.join(' '),
            })
          }
        />
      ) : (
        <div>
          <button
            type="button"
            class={`${s['primary']} ${s['big']}`}
            data-testid="said"
            onClick={() => {
              setSpoken(mark());
              props.say(task.en);
            }}
          >
            Сказал
          </button>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!typed.trim()) return;
              const r = checkAnswer(typed, task.en);
              finish({
                result: r.correct ? 'correct' : 'wrong',
                checkedBy: 'auto',
                responseMs: mark(),
                answer: typed,
              });
            }}
          >
            <p class={s['meta']}>или напечатайте (необязательно):</p>
            <input
              class={s['input']}
              value={typed}
              autoComplete="off"
              autoCapitalize="off"
              onInput={(e) => {
                mark();
                setTyped((e.target as HTMLInputElement).value);
              }}
            />
          </form>
        </div>
      )}
      {!done && spoken === null && <NotFit words={mine} onPick={props.onNotFit} />}
    </section>
  );
}

function SelfCheck(props: { en: string; say: Say; onPick: (ok: boolean) => void }) {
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

function Reveal(props: { en: string; done: Answered; say: Say; onNext: () => void }) {
  const ok = props.done.result === 'correct';
  return (
    <div>
      <p class={ok ? s['ok'] : s['bad']} data-testid="verdict">
        {ok ? '✓ Верно' : `✗ Ваш ответ: ${props.done.answer ?? ''}`}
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
    </div>
  );
}
