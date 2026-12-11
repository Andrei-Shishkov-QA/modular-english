import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Attempt, ModuleContext } from '@core/api';
import type { Construction } from '../content-schema.ts';
import { itemsOf, quizPlan, stepOf, type UItem } from '../engine/understand.ts';
import { loadHistory, packOf, recordUnderstand, understandDue } from '../runtime.ts';
import type { UStepId } from '../understand-schema.ts';
import cs from './cards.module.css';
import s from './understand.module.css';
import { UTaskView } from './UTaskView.tsx';

/**
 * Шаг «Понять» (ADR-0024): «Выбери шаблон» и «Устройство» — все задания по порядку;
 * «Вопросник» — 10 вопросов за заход (сначала ошибки и новые). Каждый ответ — в журнал.
 */
export function Understand(props: {
  ctx: ModuleContext;
  construction: Construction;
  step: UStepId;
  onExit: () => void;
}) {
  const { ctx, construction } = props;
  const pack = packOf(ctx).data;
  const file = pack.understand.get(construction.id);
  const [items, setItems] = useState<UItem[] | null>(null);
  const [n, setN] = useState(0);
  const [answers, setAnswers] = useState<Attempt[]>([]);
  const [round, setRound] = useState(0);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const titles = useMemo(() => new Map(pack.constructions.map((c) => [c.id, c.title])), [pack]);
  const random = useMemo(() => ctx.services.random.fork('understand'), [ctx]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      if (!ctx.core.sessions.current()) await ctx.core.sessions.start({ mode: 'short' });
      const step = file && stepOf(file, props.step);
      if (!file || !step) return alive && setItems([]);
      const list =
        props.step === 'quiz'
          ? quizPlan({
              file,
              history: await loadHistory(ctx),
              due: await understandDue(ctx),
              random: ctx.core.sessions.random(`quiz-${round}`),
            })
          : itemsOf(step);
      if (alive) {
        setItems(list);
        setN(0);
      }
    })();
    return () => {
      alive = false;
    };
  }, [round]);

  const exit = async () => {
    await saving.current;
    await ctx.core.sessions.finish();
    props.onExit();
  };

  if (!items) return <p>Готовлю задания…</p>;
  const item = items[n];
  const title = file?.steps.find((x) => x.id === props.step)?.title ?? '';

  if (!item) {
    const ok = answers.filter((a) => a.result === 'correct').length;
    return (
      <section class={s['task']} data-testid="u-result">
        <h2>{title}</h2>
        <p class={s['ask']} data-testid="u-score">
          Верно {ok} из {answers.length}
        </p>
        {props.step === 'quiz' && (
          <button
            type="button"
            class={s['primary']}
            data-testid="u-more"
            onClick={() => {
              setAnswers([]);
              setRound((r) => r + 1);
            }}
          >
            Ещё 10 вопросов
          </button>
        )}
        <button
          type="button"
          class={s['secondary']}
          data-testid="u-back"
          onClick={() => void exit()}
        >
          К конструкции
        </button>
      </section>
    );
  }

  return (
    <div data-testid="understand" data-step={props.step}>
      <div class={cs['top']}>
        <button
          type="button"
          class={cs['close']}
          aria-label="Закончить"
          data-testid="u-stop"
          onClick={() => void exit()}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M6 6l12 12M18 6L6 18"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
            />
          </svg>
        </button>
        <span class={cs['bar']} aria-hidden="true">
          <span style={{ width: `${(n / items.length) * 100}%` }} />
        </span>
        <span class={cs['count']} data-testid="u-count">
          {n + 1} / {items.length}
        </span>
      </div>
      <p class={s['muted']}>
        {title}
        {item.groupTitle ? ` · ${item.groupTitle}` : ''}
      </p>
      <UTaskView
        key={`${round}-${n}`}
        item={item}
        titles={titles}
        random={random}
        clock={ctx.services.clock}
        onAnswer={(o) => {
          saving.current = recordUnderstand(ctx, construction.id, props.step, item, o).then(
            (a) => setAnswers((xs) => [...xs, a]),
            (e: unknown) => ctx.log.error('ответ не записан в журнал', e),
          );
        }}
        onNext={() => void saving.current.then(() => setN((x) => x + 1))}
      />
    </div>
  );
}
