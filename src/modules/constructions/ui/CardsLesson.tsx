import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Attempt, ModuleContext } from '@core/api';
import {
  createCardsLesson,
  type CardItem,
  type CardsLesson as Lesson,
  type StageChange,
} from '../engine/cards-lesson.ts';
import { cardsDue, loadHistory, packOf, recordCard, type CardOutcome } from '../runtime.ts';
import { loadPortion, loadResume, saveResume, savePortion } from '../prefs.ts';
import { speaker } from './speak.ts';
import { CardsSummary } from './CardsSummary.tsx';
import s from './cards.module.css';
import { FlashCard } from './FlashCard.tsx';
import { PortionPicker } from './PortionPicker.tsx';
import { NewStage, StagePill } from './StagePill.tsx';
import v from './v3.ts';

/**
 * Занятие на карточках порциями (ADR-0023, ADR-0025): N карточек, потом итог и «Ещё порцию».
 * Выйти можно в любой момент (✕): ответы уже в журнале, а карточка, на которой вышли,
 * и счёт порции запоминаются — вернулся, продолжил. Результат — только в журнал.
 */

type View =
  | { kind: 'loading' }
  | { kind: 'card'; item: CardItem }
  | { kind: 'stage'; change: StageChange }
  | { kind: 'summary' };

export function CardsLesson(props: {
  ctx: ModuleContext;
  mode: 'short' | 'review';
  focus?: string;
  scope?: ReadonlySet<string>;
  onExit: () => void;
  onMore: () => void;
  finishLabel?: string;
}) {
  const { ctx } = props;
  const key = props.focus ?? 'review';
  const lesson = useRef<Lesson | null>(null);
  const change = useRef<StageChange | null>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const portionRef = useRef(15);
  const doneBefore = useRef(0);
  const [view, setView] = useState<View>({ kind: 'loading' });
  const [answers, setAnswers] = useState<Attempt[]>([]);
  const [changes, setChanges] = useState<StageChange[]>([]);
  const [portion, setPortion] = useState(15);
  const [picker, setPicker] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const say = useMemo(() => speaker(ctx, setNotice), [ctx]);
  const answered = useRef(0);

  const advance = () => {
    const l = lesson.current;
    if (!l || doneBefore.current + answered.current >= portionRef.current) {
      void saveResume(ctx, null);
      return setView({ kind: 'summary' });
    }
    const item = l.next();
    if (!item) void saveResume(ctx, null);
    setView(item ? { kind: 'card', item } : { kind: 'summary' });
  };

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [p, resume] = await Promise.all([loadPortion(ctx), loadResume(ctx, key)]);
      await ctx.core.sessions.start({ mode: props.mode });
      const history = await loadHistory(ctx);
      const due = await cardsDue(ctx);
      if (!alive) return;
      portionRef.current = p;
      setPortion(p);
      doneBefore.current = resume?.done ?? 0;
      lesson.current = createCardsLesson({
        pack: packOf(ctx).data,
        history,
        due,
        mode: props.mode === 'review' ? 'review' : 'short',
        random: ctx.core.sessions.random('cards'),
        portion: Infinity,
        now: ctx.services.clock.now(),
        ...(props.focus ? { focus: props.focus } : {}),
        ...(props.scope ? { scope: props.scope } : {}),
        ...(resume ? { resume: { cardId: resume.cardId, dir: resume.dir } } : {}),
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
    answered.current += 1;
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

  /** ✕: запомнить, где вышли, и уйти — без итога. */
  const exit = async () => {
    await saving.current;
    if (view.kind === 'card') {
      await saveResume(ctx, {
        key,
        cardId: view.item.card.id,
        dir: view.item.direction,
        done: doneBefore.current + answered.current,
        at: ctx.services.clock.now(),
      });
    }
    await ctx.core.sessions.finish();
    props.onExit();
  };

  const finish = async () => {
    await ctx.core.sessions.finish();
    props.onExit();
  };

  const changePortion = (n: number) => {
    portionRef.current = n;
    setPortion(n);
    setPicker(false);
    void savePortion(ctx, n);
  };

  if (view.kind === 'summary') {
    return (
      <CardsSummary
        answers={answers}
        changes={changes}
        onMore={async () => {
          await ctx.core.sessions.finish();
          props.onMore();
        }}
        onFinish={() => void finish()}
        {...(props.finishLabel ? { finishLabel: props.finishLabel } : {})}
      />
    );
  }
  const n = doneBefore.current + answers.length;
  return (
    <div data-testid="cards-lesson">
      <div class={s['top']}>
        <button
          type="button"
          class={s['close']}
          aria-label="Выйти"
          data-testid="stop"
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
        <span class={s['bar']} aria-hidden="true">
          <span style={{ width: `${Math.min(100, (n / portion) * 100)}%` }} />
        </span>
        <button
          type="button"
          class={v['chipBtn']}
          data-testid="portion-chip"
          aria-expanded={picker}
          onClick={() => setPicker(!picker)}
        >
          <span data-testid="cards-count">{n}</span> / {portion} ▾
        </button>
      </div>
      {picker && (
        <div class={v['panel']}>
          <span class={v['muted']}>Карточек в порции</span>
          <PortionPicker value={portion} onChange={changePortion} />
        </div>
      )}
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
