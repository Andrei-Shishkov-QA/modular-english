import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Attempt, ModuleContext } from '@core/api';
import type { Construction } from '../content-schema.ts';
import {
  cardsOverview,
  needToPass,
  pathShare,
  type CardsProgress,
} from '../engine/cards-progress.ts';
import type { LessonMode } from '../engine/lesson.ts';
import { loadHistory, packOf } from '../runtime.ts';
import { CardsKnow } from './CardsKnow.tsx';
import { CardsLesson } from './CardsLesson.tsx';
import { CARD_STAGES } from './card-stage-texts.ts';
import { ConstructionCard } from './ConstructionCard.tsx';
import { ConstructionList, type ListItem } from './ConstructionList.tsx';
import s from './lesson.module.css';
import { Sources } from './Sources.tsx';
import { speaker } from './speak.ts';
import { Start } from './Start.tsx';
import { Understand } from './Understand.tsx';
import { UnderstandBlock } from './UnderstandBlock.tsx';
import type { UStepId } from '../understand-schema.ts';

/**
 * Экран модуля на карточках (ADR-0023): режимы и список конструкций → карточка
 * конструкции → занятие (вся программа или одна конструкция) или «Я это знаю» → обратно.
 */
/**
 * Занятия по всей программе (10 / 5 минут, «Только повторение») пока скрыты: учим по одной
 * конструкции — тап в списке → карточка → «Заниматься» (Андрей, 2026-12-11). Код остаётся.
 */
const PROGRAM_LESSONS = false;

type View =
  | { kind: 'home' }
  | { kind: 'card'; id: string }
  | { kind: 'lesson'; mode: LessonMode; focus?: string }
  | { kind: 'know'; c: Construction }
  | { kind: 'understand'; c: Construction; step: UStepId }
  | { kind: 'sources' };

function listItem(p: CardsProgress, i: number, all: readonly CardsProgress[]): ListItem {
  const prev = all
    .slice(0, i)
    .filter((x) => x.cards.length > 0)
    .at(-1);
  const { stage, started } = p.info;
  const label =
    p.cards.length === 0
      ? 'Карточки готовятся'
      : stage === 5
        ? 'Изучена'
        : !started
          ? 'Новая'
          : `Этап ${stage} из 4`;
  return {
    construction: p.construction,
    locked: p.locked,
    stage,
    label,
    share: pathShare(p),
    waitFor: prev?.construction.title,
  };
}

export function Root({ ctx, start }: { ctx: ModuleContext; start?: LessonMode }) {
  const [view, setView] = useState<View>(
    start ? { kind: 'lesson', mode: start } : { kind: 'home' },
  );
  const [list, setList] = useState<CardsProgress[]>([]);
  const [history, setHistory] = useState<Attempt[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const say = useMemo(() => speaker(ctx, setNotice), [ctx]);
  const pack = packOf(ctx).data;

  useEffect(() => {
    if (view.kind !== 'home' && view.kind !== 'card') return;
    void loadHistory(ctx).then((h) => {
      setHistory(h);
      setList(cardsOverview(pack.constructions, pack.cards, h));
    });
  }, [view.kind]);

  const home = () => setView({ kind: 'home' });

  if (view.kind === 'lesson') {
    const back = view.focus ? () => setView({ kind: 'card', id: view.focus as string }) : home;
    return (
      <CardsLesson
        ctx={ctx}
        mode={view.mode}
        onExit={back}
        {...(view.focus ? { focus: view.focus } : {})}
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
  if (view.kind === 'card') {
    const i = list.findIndex((p) => p.construction.id === view.id);
    const p = list[i];
    const has = !!p && p.cards.length > 0;
    const understand = p && pack.understand.get(p.construction.id);
    const prev = list
      .slice(0, Math.max(0, i))
      .filter((x) => x.cards.length > 0)
      .at(-1);
    return (
      <div>
        <button type="button" class={s['link']} data-testid="card-back" onClick={home}>
          ‹ Все конструкции
        </button>
        {notice && <p class={s['meta']}>{notice}</p>}
        {p && (
          <ConstructionCard
            construction={p.construction}
            locked={p.locked}
            prevTitle={prev?.construction.title}
            pack={pack}
            say={say}
            path={CARD_STAGES}
            here={has ? p.info.stage : 0}
            note={
              !has
                ? 'Карточки для этой конструкции ещё готовятся.'
                : p.info.stage < 5
                  ? `Следующий этап — когда «знаю» у ${needToPass(p.cards.length)} из ${p.cards.length} карточек. Сейчас: ${p.info.known}.`
                  : undefined
            }
            onStudy={
              has ? (c) => setView({ kind: 'lesson', mode: 'short', focus: c.id }) : undefined
            }
            onKnowIt={has && p.info.stage < 4 ? (c) => setView({ kind: 'know', c }) : undefined}
            knowLabel="Я это уже знаю — проверка из 10 карточек"
          >
            {understand && (
              <UnderstandBlock
                file={understand}
                history={history}
                onStep={(step) => setView({ kind: 'understand', c: p.construction, step })}
              />
            )}
          </ConstructionCard>
        )}
      </div>
    );
  }
  return (
    <div>
      {PROGRAM_LESSONS && (
        <Start
          constructions={pack.constructions.length}
          onStart={(mode) => setView({ kind: 'lesson', mode })}
        />
      )}
      {list.length > 0 && (
        <ConstructionList
          list={list.map(listItem)}
          onOpen={(c) => setView({ kind: 'card', id: c.id })}
          onSources={() => setView({ kind: 'sources' })}
        />
      )}
    </div>
  );
}
