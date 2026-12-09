import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ModuleContext, Pos } from '@core/api';
import { createLesson, type Lesson, type LessonMode, type Planned } from '../engine/lesson.ts';
import { lessonInput, loadUserWords, packOf, recordOutcome, type Outcome } from '../runtime.ts';
import { Intro } from './Intro.tsx';
import { StageIntro } from './StageSheet.tsx';
import s from './lesson.module.css';
import { speaker } from './speak.ts';
import { Summary, type Done } from './Summary.tsx';
import { TaskCard } from './TaskCard.tsx';

/**
 * Занятие (C-48, ADR-0014 §4): сессию открывает ядро; на конце времени текущее задание
 * доделывается, потом итог; «ещё 3 минуты» — по кнопке. Результат — только в журнал.
 */
/** Настройка пользователя: конструкция → последний объяснённый этап. */
const SEEN_KEY = 'constructions.stageSeen';

type View =
  | { kind: 'loading' }
  | { kind: 'intro'; planned: Planned }
  | { kind: 'stage'; planned: Planned }
  | { kind: 'task'; planned: Planned }
  | { kind: 'summary' };

export function LessonView(props: {
  ctx: ModuleContext;
  mode: LessonMode;
  /** Занятие на одну конструкцию (из карточки). */
  focus?: string;
  tilesMode: boolean;
  onExit: () => void;
}) {
  const { ctx } = props;
  const pack = packOf(ctx).data;
  const lesson = useRef<Lesson | null>(null);
  const timeUp = useRef(false);
  const busy = useRef(false);
  const [view, setView] = useState<View>({ kind: 'loading' });
  const [done, setDone] = useState<Done[]>([]);
  const [words, setWords] = useState<ReadonlyMap<string, string>>(new Map());
  const [notice, setNotice] = useState<string | null>(null);
  // После первого удачного распознавания следующие задания слушают сами (ADR-0020).
  const [autoListen, setAutoListen] = useState(false);
  // Какой этап каждой конструкции уже объяснён экраном «Новый этап» (v0.2).
  const seen = useRef<Record<string, number>>({});
  const say = useMemo(() => speaker(ctx, setNotice), [ctx]);
  const random = useMemo(() => ctx.services.random.fork('tiles'), [ctx]);

  const refreshWords = async () => {
    const list = await loadUserWords(ctx);
    setWords(new Map(list.map((w) => [w.id, w.enKey])));
    return list;
  };

  const advance = () => {
    const l = lesson.current;
    const s0 = ctx.core.sessions.current();
    if (!l || !s0 || timeUp.current) return setView({ kind: 'summary' });
    const elapsed = s0.plannedMs + s0.extendedMs - ctx.core.sessions.timeLeftMs();
    const p = l.next(elapsed);
    if (!p) return setView({ kind: 'summary' });
    const fresh = p.stage.stage > (seen.current[p.construction.id] ?? 0);
    setView(
      p.intro
        ? { kind: 'intro', planned: p }
        : fresh
          ? { kind: 'stage', planned: p }
          : { kind: 'task', planned: p },
    );
  };

  useEffect(() => {
    let alive = true;
    void (async () => {
      await ctx.core.sessions.start({ mode: props.mode, onTimeUp: () => (timeUp.current = true) });
      const input = await lessonInput(ctx, props.mode, props.focus);
      await refreshWords();
      seen.current = (await ctx.core.settings.get<Record<string, number>>(SEEN_KEY)) ?? {};
      if (!alive) return;
      lesson.current = createLesson(input);
      advance();
    })();
    return () => {
      alive = false;
      ctx.services.speech?.cancel();
    };
  }, []);

  const onAnswer = async (p: Planned, o: Outcome) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const attempt = await recordOutcome(ctx, p, o);
      lesson.current?.record(p, attempt);
      setDone((d) => [...d, { planned: p, attempt }]);
      advance();
    } finally {
      busy.current = false;
    }
  };

  const onNotFit = async (id: string, pos: Pos) => {
    await ctx.core.lexicon.setPos(id, pos);
    lesson.current?.setUserWords(await refreshWords());
    advance();
  };

  const stageSeen = (p: Planned) => {
    seen.current = { ...seen.current, [p.construction.id]: p.stage.stage };
    void ctx.core.settings.set(SEEN_KEY, seen.current);
    setView({ kind: 'task', planned: p });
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

  return (
    <div data-testid="lesson">
      {notice && <p class={s['meta']}>{notice}</p>}
      {view.kind !== 'summary' && view.kind !== 'loading' && (
        <p class={s['row']}>
          <span class={s['meta']}>Заданий: {done.length}</span>
          <button
            type="button"
            class={s['btn']}
            data-testid="stop"
            onClick={() => setView({ kind: 'summary' })}
          >
            Завершить
          </button>
        </p>
      )}
      {view.kind === 'loading' && <p>Готовлю занятие…</p>}
      {view.kind === 'intro' && (
        <Intro
          construction={view.planned.construction}
          variant={view.planned.variant}
          say={say}
          onNext={() => setView({ kind: 'task', planned: view.planned })}
        />
      )}
      {view.kind === 'stage' && (
        <StageIntro planned={view.planned} onNext={() => stageSeen(view.planned)} />
      )}
      {view.kind === 'task' && (
        <TaskCard
          key={`${view.planned.n}-${view.planned.task.promptKey}`}
          planned={view.planned}
          grammar={pack.grammar}
          tilesMode={props.tilesMode}
          clock={ctx.services.clock}
          random={random}
          say={say}
          userWords={words}
          onAnswer={(o) => void onAnswer(view.planned, o)}
          onNotFit={(id, pos) => void onNotFit(id, pos)}
          asr={props.tilesMode ? undefined : ctx.services.recognition}
          autoListen={autoListen}
          onListened={setAutoListen}
        />
      )}
      {view.kind === 'summary' && (
        <Summary
          done={done}
          timeUp={timeUp.current}
          onExtend={() => void extend()}
          onFinish={() => void finish()}
        />
      )}
    </div>
  );
}
