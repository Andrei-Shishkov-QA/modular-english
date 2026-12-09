import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Asr } from '@ports/asr';
import type { Clock } from '@ports/clock';
import type { Pos } from '@core/api';
import type { Random } from '@ports/random';
import type { Grammar } from '../engine/assemble.ts';
import type { Planned } from '../engine/lesson.ts';
import { tilesCorrect } from '../engine/mechanics.ts';
import { checkAnswer } from '../engine/normalize.ts';
import type { Outcome } from '../runtime.ts';
import s from './lesson.module.css';
import { Reveal, SelfCheck, type Answered } from './Answer.tsx';
import { NotFit } from './NotFit.tsx';
import type { Say } from './speak.ts';
import { SpeakAnswer } from './SpeakAnswer.tsx';
import { TaskPrompt } from './TaskPrompt.tsx';
import { Tiles } from './Tiles.tsx';

/**
 * Одно задание (ADR-0014 §6, ADR-0020): вслух с распознаванием → ✓/✗ (можно поправить);
 * без распознавания — «Сказал» → эталон → самопроверка; печать — по желанию;
 * плитки — для знакомства и режима «не могу говорить». Время — до начала ответа.
 */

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
  /** Распознавание речи (ADR-0020); нет — самопроверка. */
  asr?: Asr | undefined;
  /** Слушать сразу, без нажатия: в этом занятии распознавание уже сработало. */
  autoListen?: boolean;
  onListened?: (ok: boolean) => void;
}) {
  const { planned: p, clock } = props;
  const { task } = p;
  const shown = useRef({ at: clock.now(), mono: clock.monotonic() });
  const started = useRef<number | null>(null);
  const [typed, setTyped] = useState('');
  const [done, setDone] = useState<Answered | null>(null);
  const [spoken, setSpoken] = useState<number | null>(null);
  // Распознавание включаем, только если оно настроено (движок выбран, ключ есть).
  const [voice, setVoice] = useState<'asr' | 'self'>('self');
  useEffect(() => {
    const asr = props.asr;
    if (!asr) return;
    void (asr.ready?.() ?? Promise.resolve(true)).then((ok) => ok && setVoice('asr'));
  }, []);
  const [note, setNote] = useState('');
  const [bySpeech, setBySpeech] = useState(false);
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

  return (
    <section class={s['card']} data-testid="task" data-mechanic={p.mechanic}>
      <TaskPrompt planned={p} grammar={props.grammar} ru={plainRu(task.hint)} />

      {note && (
        <p class={s['meta']} data-testid="asr-note">
          Распознавание не сработало: {note}
        </p>
      )}
      {done ? (
        <Reveal
          en={task.en}
          done={done}
          say={props.say}
          onNext={() => submit(done)}
          {...(bySpeech && done.result === 'wrong'
            ? { onOverride: () => submit({ ...done, result: 'correct', checkedBy: 'self' }) }
            : {})}
        />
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
      ) : voice === 'asr' && props.asr ? (
        <SpeakAnswer
          en={task.en}
          asr={props.asr}
          auto={!!props.autoListen}
          since={() => clock.monotonic() - shown.current.mono}
          onHeard={(r) => {
            started.current = r.responseMs;
            setBySpeech(true);
            props.onListened?.(true);
            finish({
              result: r.correct ? 'correct' : 'wrong',
              checkedBy: 'auto',
              responseMs: r.responseMs,
              answer: r.heard,
            });
          }}
          onFallback={(why) => {
            setNote(why);
            setVoice('self');
            props.onListened?.(false);
          }}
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

/** Метки изменений («[вчера]», «[не]») показываются отдельно, под фразой (v0.2). */
export const plainRu = (hint: string) =>
  hint
    .replace(/\[[^\]]*\]\s*/g, '')
    .replace(/^./, (c) => c.toUpperCase())
    .trim();
