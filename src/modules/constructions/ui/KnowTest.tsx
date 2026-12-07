import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Attempt, ModuleContext } from '@core/api';
import type { Construction } from '../content-schema.ts';
import { knowTestTasks } from '../engine/know-test.ts';
import type { Planned } from '../engine/lesson.ts';
import { knowTestBoosts } from '../engine/stages.ts';
import { T } from '../engine/thresholds.ts';
import { loadHistory, loadUserWords, packOf, recordOutcome } from '../runtime.ts';
import s from './lesson.module.css';
import { speaker } from './speak.ts';
import { TaskCard } from './TaskCard.tsx';

/** «Я это знаю» (ADR-0014 §5): 5 заданий вперемешку; ≥80% и быстро → сразу этап 3. */
export function KnowTest(props: {
  ctx: ModuleContext;
  construction: Construction;
  onExit: () => void;
}) {
  const { ctx } = props;
  const pack = packOf(ctx).data;
  const [tasks, setTasks] = useState<Planned[] | null>(null);
  const [answers, setAnswers] = useState<Attempt[]>([]);
  const busy = useRef(false);
  const say = useMemo(() => speaker(ctx, () => {}), [ctx]);
  const random = useMemo(() => ctx.services.random.fork('tiles'), [ctx]);

  useEffect(() => {
    void (async () => {
      await ctx.core.sessions.start({ mode: 'normal' });
      const history = await loadHistory(ctx);
      setTasks(
        knowTestTasks({
          pack,
          construction: props.construction,
          userWords: await loadUserWords(ctx),
          random: ctx.core.sessions.random('know-test'),
          seen: new Set(history.map((a) => a.promptKey)),
        }),
      );
    })();
  }, []);

  const current = tasks?.[answers.length];
  const finished = tasks !== null && !current;
  useEffect(() => {
    if (finished) void ctx.core.sessions.finish();
  }, [finished]);

  if (!tasks) return <p>Готовлю тест…</p>;
  if (finished) {
    const passed = knowTestBoosts(answers).length > 0;
    return (
      <section class={s['card']} data-testid="know-result">
        <h2>{passed ? '✓ Засчитано' : 'Пока не засчитано'}</h2>
        <p>
          Верно {answers.filter((a) => a.result === 'correct').length} из {answers.length}.{' '}
          {passed
            ? 'Конструкция сразу на этапе 3 — дальше она будет вперемешку с другими.'
            : `Нужно ${T.KNOW_TEST_TASKS} заданий, не меньше ${T.ACCURACY * 100}% верно и быстро. Конструкция пойдёт по этапам обычным порядком.`}
        </p>
        <button type="button" class={s['primary']} data-testid="know-back" onClick={props.onExit}>
          К списку
        </button>
      </section>
    );
  }
  return (
    <div data-testid="know-test">
      <p class={s['meta']}>
        «Я это знаю»: {props.construction.title} · задание {answers.length + 1} из {tasks.length}
      </p>
      <TaskCard
        key={answers.length}
        planned={current as Planned}
        grammar={pack.grammar}
        tilesMode={false}
        clock={ctx.services.clock}
        random={random}
        say={say}
        userWords={new Map()}
        onNotFit={() => {}}
        onAnswer={(o) => {
          if (busy.current) return;
          busy.current = true;
          void recordOutcome(ctx, current as Planned, { ...o, mechanic: 'know-test' })
            .then((a) => setAnswers((xs) => [...xs, a]))
            .finally(() => (busy.current = false));
        }}
      />
    </div>
  );
}
