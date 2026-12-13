import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Attempt, ModuleContext } from '@core/api';
import type { Construction } from '../content-schema.ts';
import { cardsOverview, type CardsProgress } from '../engine/cards-progress.ts';
import type { LessonMode } from '../engine/lesson.ts';
import { statusOf, type Level } from '../engine/status.ts';
import { loadLevel, saveLevel } from '../prefs.ts';
import { cardsDue, loadHistory, packOf } from '../runtime.ts';
import type { UStepId } from '../understand-schema.ts';
import { CardsKnow } from './CardsKnow.tsx';
import { CardsLesson } from './CardsLesson.tsx';
import { CxCard } from './CxCard.tsx';
import { CxList, cxName, type CxItem } from './CxList.tsx';
import { Review } from './Review.tsx';
import { Sources } from './Sources.tsx';
import { speaker } from './speak.ts';
import { Theory } from './Theory.tsx';
import { Understand } from './Understand.tsx';

/**
 * Экран модуля v0.3 (ADR-0025): список → карточка конструкции → «Заниматься» сразу ведёт
 * в занятие (порция); «Повторение» — отдельно, со списка. «Учу A1» — уровень для статусов.
 */
type View =
  | { kind: 'home' }
  | { kind: 'card'; id: string }
  | {
      kind: 'lesson';
      mode: 'short' | 'review';
      focus?: string;
      scope?: ReadonlySet<string>;
      n: number;
    }
  | { kind: 'review' }
  | { kind: 'know'; c: Construction }
  | { kind: 'understand'; c: Construction; step: UStepId }
  | { kind: 'sources' };

const label = (p: CardsProgress) =>
  p.cards.length === 0
    ? 'Карточки готовятся'
    : p.info.refresh
      ? `Повтор этапа ${p.info.stage}`
      : p.info.stage === 5
        ? 'Изучена'
        : !p.info.started
          ? 'Новая'
          : `Этап ${p.info.stage} из 4`;

const doneStages = (p: CardsProgress) =>
  p.info.refresh ? p.info.refresh.resume - 1 : p.info.stage - 1;

export function Root({ ctx, start }: { ctx: ModuleContext; start?: LessonMode }) {
  const [view, setView] = useState<View>(
    start
      ? { kind: 'lesson', mode: start === 'review' ? 'review' : 'short', n: 0 }
      : { kind: 'home' },
  );
  const [list, setList] = useState<CardsProgress[]>([]);
  const [history, setHistory] = useState<Attempt[]>([]);
  const [due, setDue] = useState<ReadonlySet<string>>(new Set());
  const [level, setLevel] = useState<Level>('A1');
  const [notice, setNotice] = useState<string | null>(null);
  const say = useMemo(() => speaker(ctx, setNotice), [ctx]);
  const pack = packOf(ctx).data;

  useEffect(() => {
    if (view.kind !== 'home' && view.kind !== 'card' && view.kind !== 'review') return;
    void Promise.all([loadHistory(ctx), cardsDue(ctx), loadLevel(ctx)]).then(([h, d, l]) => {
      setHistory(h);
      setDue(d);
      setLevel(l);
      setList(cardsOverview(pack.constructions, pack.cards, h));
    });
  }, [view.kind]);

  const home = () => setView({ kind: 'home' });
  const status = (p: CardsProgress) => statusOf(p.construction.cefr, p.info, level);

  if (view.kind === 'lesson') {
    const back = view.focus ? () => setView({ kind: 'card', id: view.focus as string }) : home;
    return (
      <CardsLesson
        key={view.n}
        ctx={ctx}
        mode={view.mode}
        onExit={back}
        onMore={() => setView({ ...view, n: view.n + 1 })}
        finishLabel={view.focus ? 'К конструкции' : 'К конструкциям'}
        {...(view.focus ? { focus: view.focus } : {})}
        {...(view.scope ? { scope: view.scope } : {})}
      />
    );
  }
  if (view.kind === 'know') {
    const back = () => setView({ kind: 'card', id: view.c.id });
    return <CardsKnow ctx={ctx} construction={view.c} onExit={back} />;
  }
  if (view.kind === 'understand') {
    const back = () => setView({ kind: 'card', id: view.c.id });
    return <Understand ctx={ctx} construction={view.c} step={view.step} onExit={back} />;
  }
  if (view.kind === 'sources') return <Sources constructions={pack.constructions} onBack={home} />;
  if (view.kind === 'review') {
    return (
      <Review
        ctx={ctx}
        list={list}
        due={due}
        level={level}
        onBack={home}
        onStart={(scope) =>
          setView({ kind: 'lesson', mode: 'review', n: 0, ...(scope ? { scope } : {}) })
        }
      />
    );
  }
  if (view.kind === 'card') {
    const i = list.findIndex((p) => p.construction.id === view.id);
    const p = list[i];
    if (!p) return null;
    const has = p.cards.length > 0;
    const prev = list
      .slice(0, Math.max(0, i))
      .filter((x) => x.cards.length > 0)
      .at(-1);
    return (
      <div>
        {notice && <p>{notice}</p>}
        <CxCard
          construction={p.construction}
          status={status(p)}
          locked={p.locked}
          prevTitle={prev ? cxName(prev.construction) : undefined}
          info={has ? p.info : null}
          cards={p.cards.length}
          onBack={home}
          onStudy={
            has
              ? () => setView({ kind: 'lesson', mode: 'short', focus: p.construction.id, n: 0 })
              : undefined
          }
          onKnowIt={
            has && p.info.stage < 4 ? () => setView({ kind: 'know', c: p.construction }) : undefined
          }
        >
          <Theory
            construction={p.construction}
            pack={pack}
            say={say}
            understand={pack.understand.get(p.construction.id)}
            history={history}
            onStep={(step) => setView({ kind: 'understand', c: p.construction, step })}
          />
        </CxCard>
      </div>
    );
  }
  const items: CxItem[] = list.map((p) => ({
    construction: p.construction,
    locked: p.locked,
    status: status(p),
    stage: p.info.stage,
    doneStages: doneStages(p),
    label: label(p),
  }));
  return list.length === 0 ? null : (
    <CxList
      items={items}
      level={level}
      onLevel={(l) => {
        setLevel(l);
        void saveLevel(ctx, l);
      }}
      due={due.size}
      onReview={() => setView({ kind: 'review' })}
      onOpen={(c) => setView({ kind: 'card', id: c.id })}
      onSources={() => setView({ kind: 'sources' })}
    />
  );
}
