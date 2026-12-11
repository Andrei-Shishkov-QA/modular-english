import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Attempt, ModuleContext } from '@core/api';
import {
  createCardsLesson,
  type CardItem,
  type CardsLesson as Lesson,
  type StageChange,
} from '../engine/cards-lesson.ts';
import type { LessonMode } from '../engine/lesson.ts';
import { cardsDue, loadHistory, packOf, recordCard, type CardOutcome } from '../runtime.ts';
import { speaker } from './speak.ts';
import { CardsSummary } from './CardsSummary.tsx';
import s from './cards.module.css';
import { FlashCard } from './FlashCard.tsx';
import { NewStage, StagePill } from './StagePill.tsx';

/**
 * Занятие на карточках (ADR-0023): 10 или 5 минут (сессию открывает ядро). На конце
 * времени текущая карточка доделывается, потом итог. Результат — только в журнал.
 */

type View =
  | { kind: 'loading' }
  | { kind: 'card'; item: CardItem }
  | { kind: 'stage'; change: StageChange }
  | { kind: 'summary' };

export function CardsLesson(props: {
  ctx: ModuleContext;
  mode: LessonMode;
  focus?: string;
  onExit: () => void;
}) {
  const { ctx } = props;
  const lesson = useRef<Lesson | null>(null);
  const timeUp = useRef(false);
  const change = useRef<StageChange | null>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const [view, setView] = useState<View>({ kind: 'loading' });
  const [answers, setAnswers] = useState<Attempt[]>([]);
  const [changes, setChanges] = useState<StageChange[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const say = useMemo(() => speaker(ctx, setNotice), [ctx]);

  const advance = () => {
    const l = lesson.current;
    if (!l || timeUp.current || !ctx.core.sessions.current()) return setView({ kind: 'summary' });
    const item = l.next();
    setView(item ? { kind: 'card', item } : { kind: 'summary' });
  };

  useEffect(() => {
    let alive = true;
    void (async () => {
      await ctx.core.sessions.start({ mode: props.mode, onTimeUp: () => (timeUp.current = true) });
      const history = await loadHistory(ctx);
      const due = await cardsDue(ctx);
      if (!alive) return;
      lesson.current = createCardsLesson({
        pack: packOf(ctx).data,
        history,
        due,
        mode: props.mode,
        random: ctx.core.sessions.random('cards'),
        ...(props.focus ? { focus: props.focus } : {}),
      });
      advance();
    })();
    return () => {
      alive = false;
      ctx.services.speech?.cancel();
    };
  }, []);

  /** Ответ пишем сразу; новый этап покажем, когда карточка уедет. */
  const onAnswer = (item: CardItem, o: CardOutcome) => {
    saving.current = recordCard(ctx, item, o).then(
      (a) => {
        setAnswers((xs) => [...xs, a]);
        const c = lesson.current?.record(item, a) ?? null;
        if (c) {
          change.current = c;
          setChanges((xs) => [...xs, c]);
        }
      },
      (e: unknown) => ctx.log.error('карточка не записана в журнал', e),
    );
  };

  const onGone = async () => {
    await saving.current;
    const c = change.current;
    change.current = null;
    if (c) setView({ kind: 'stage', change: c });
    else advance();
  };

  const finish = async () => {
    await ctx.core.sessions.finish();
    props.onExit();
  };

  const extend = async () => {
    await ctx.core.sessions.extend();
    timeUp.current = false;
    advance();
  };

  const session = ctx.core.sessions.current();
  const planned = session ? session.plannedMs + session.extendedMs : 1;
  const elapsed = session ? planned - ctx.core.sessions.timeLeftMs() : 0;

  if (view.kind === 'summary') {
    return (
      <CardsSummary
        answers={answers}
        changes={changes}
        timeUp={timeUp.current}
        onExtend={() => void extend()}
        onFinish={() => void finish()}
      />
    );
  }
  return (
    <div data-testid="cards-lesson">
      <div class={s['top']}>
        <button
          type="button"
          class={s['close']}
          aria-label="Закончить"
          data-testid="stop"
          onClick={() => setView({ kind: 'summary' })}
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
        <span class={s['bar']} aria-hidden="true">
          <span style={{ width: `${Math.min(100, (elapsed / planned) * 100)}%` }} />
        </span>
        <span class={s['count']} data-testid="cards-count">
          {answers.length}
        </span>
      </div>
      {notice && <p class={s['explain']}>{notice}</p>}
      {view.kind === 'loading' && <p>Готовлю карточки…</p>}
      {view.kind === 'card' && (
        <>
          <StagePill item={view.item} />
          <FlashCard
            key={`${view.item.n}-${view.item.card.id}`}
            item={view.item}
            say={say}
            clock={ctx.services.clock}
            onAnswer={(o) => onAnswer(view.item, o)}
            onGone={() => void onGone()}
          />
        </>
      )}
      {view.kind === 'stage' && <NewStage change={view.change} onNext={advance} />}
    </div>
  );
}
