import { useMemo, useRef, useState } from 'preact/hooks';
import type { Clock } from '@ports/clock';
import type { Random } from '@ports/random';
import { buildCorrect, multiCorrect, optionLabel, type UItem } from '../engine/understand.ts';
import type { UnderstandOutcome } from '../runtime.ts';
import type { NoteTag } from '../understand-schema.ts';
import s from './understand.module.css';

/**
 * Одно задание «Понять» (ADR-0024): сверху — что сделать (ⓘ — зачем), ответ тапами,
 * после ответа — ✓/✗, пометка и одна строка «почему»; «Подробнее» — свёрнутые тезисы.
 */

export const TAG_LABEL: Record<NoteTag, string> = {
  rule: 'Правило',
  remember: 'Просто запомни',
  dontmix: 'Не путать',
  mistake: 'Частая ошибка',
};

interface Done {
  ok: boolean;
  /** Что выбрано — для подсветки. */
  picked: string[];
}

export function UTaskView(props: {
  item: UItem;
  titles: ReadonlyMap<string, string>;
  random: Random;
  clock: Clock;
  onAnswer: (o: UnderstandOutcome) => void;
  onNext: () => void;
}) {
  const { item, clock } = props;
  const { task } = item;
  const shown = useRef({ at: clock.now(), mono: clock.monotonic() });
  const first = useRef<number | null>(null);
  const [why, setWhy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [built, setBuilt] = useState<string[]>([]);
  const [marked, setMarked] = useState<Set<number>>(new Set());
  const order = useMemo(
    () =>
      task.type === 'choice'
        ? props.random.shuffle(task.options)
        : task.type === 'build'
          ? props.random.shuffle(task.chips)
          : [],
    [task],
  );

  const touch = () => (first.current ??= clock.monotonic() - shown.current.mono);
  const finish = (ok: boolean, picked: string[]) => {
    const responseMs = touch();
    setDone({ ok, picked });
    props.onAnswer({ ok, responseMs, shownAt: shown.current.at, answer: picked.join(' | ') });
  };

  const label = (o: string) => optionLabel(o, props.titles);

  return (
    <section class={s['task']} data-testid="u-task" data-type={task.type}>
      <div class={s['head']}>
        <p class={s['do']}>{item.do}</p>
        <button
          type="button"
          class={s['info']}
          aria-label="Зачем это"
          aria-expanded={why}
          data-testid="u-why"
          onClick={() => setWhy((x) => !x)}
        >
          ⓘ
        </button>
      </div>
      {why && (
        <p class={s['muted']} data-testid="u-why-text">
          {item.why}
        </p>
      )}
      <p class={s['ask']}>{task.ask}</p>

      {task.type === 'choice' && (
        <div class={s['options']}>
          {order.map((o) => {
            const right = o === task.options[0];
            const state = !done ? '' : right ? s['right'] : done.picked[0] === o ? s['wrong'] : '';
            return (
              <button
                key={o}
                type="button"
                class={`${s['option']} ${state}`}
                data-testid="u-option"
                data-right={right}
                disabled={!!done}
                onClick={() => finish(right, [o])}
              >
                {label(o)}
              </button>
            );
          })}
        </div>
      )}

      {task.type === 'build' && (
        <>
          <p class={s['built']} data-testid="u-built">
            {built.length ? built.join(' ') : '…'}
          </p>
          {!done && (
            <div class={s['chips']}>
              {order.map((c) => (
                <button
                  key={c}
                  type="button"
                  class={s['chip']}
                  data-testid="u-chip"
                  disabled={built.includes(c)}
                  onClick={() => {
                    touch();
                    const next = [...built, c];
                    setBuilt(next);
                    if (next.length === task.answer.length) {
                      finish(buildCorrect(next, task.answer), next);
                    }
                  }}
                >
                  {c}
                </button>
              ))}
              {built.length > 0 && (
                <button type="button" class={s['reset']} onClick={() => setBuilt([])}>
                  Сбросить
                </button>
              )}
            </div>
          )}
        </>
      )}

      {task.type === 'multi' && (
        <div class={s['options']}>
          {task.items.map((x, i) => {
            const on = marked.has(i);
            const state = !done ? (on ? s['on'] : '') : x.ok ? s['right'] : on ? s['wrong'] : '';
            return (
              <button
                key={x.text}
                type="button"
                class={`${s['option']} ${state}`}
                data-testid="u-item"
                aria-pressed={on}
                disabled={!!done}
                onClick={() => {
                  touch();
                  const m = new Set(marked);
                  if (on) m.delete(i);
                  else m.add(i);
                  setMarked(m);
                }}
              >
                {done ? (x.ok ? '✓ ' : '✗ ') : ''}
                {x.text}
                {done && x.why ? <span class={s['muted']}> — {x.why}</span> : null}
              </button>
            );
          })}
          {!done && (
            <button
              type="button"
              class={s['primary']}
              data-testid="u-check"
              onClick={() =>
                finish(
                  multiCorrect(
                    marked,
                    task.items.map((x) => x.ok),
                  ),
                  [...marked].map((i) => task.items[i]?.text ?? ''),
                )
              }
            >
              Проверить
            </button>
          )}
        </div>
      )}

      {done && (
        <div class={s['verdict']} data-testid="u-verdict" data-ok={done.ok}>
          <p class={done.ok ? s['okText'] : s['badText']}>
            {done.ok ? '✓ Верно' : '✗ Неверно'}
            {task.type === 'build' && !done.ok ? ` · ${task.answer.join(' ')}` : ''}
          </p>
          {task.type !== 'multi' && (
            <p>
              {task.type === 'choice' && <span class={s['tag']}>{TAG_LABEL[task.tag]}</span>}{' '}
              {task.why}
            </p>
          )}
          {task.type === 'choice' && task.more && (
            <details class={s['more']}>
              <summary>Подробнее</summary>
              <ul>
                {task.more.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </details>
          )}
          <button type="button" class={s['primary']} data-testid="u-next" onClick={props.onNext}>
            Дальше
          </button>
        </div>
      )}
    </section>
  );
}
