import { useEffect, useMemo, useState } from 'preact/hooks';
import type { ModuleContext } from '@core/api';
import type { Construction } from '../content-schema.ts';
import type { LessonMode } from '../engine/lesson.ts';
import { overview, type ConstructionProgress } from '../engine/overview.ts';
import { loadHistory, packOf, tzOffsetMin } from '../runtime.ts';
import { ConstructionCard } from './ConstructionCard.tsx';
import { ConstructionList } from './ConstructionList.tsx';
import { KnowTest } from './KnowTest.tsx';
import { LessonView } from './LessonView.tsx';
import s from './lesson.module.css';
import { Sources } from './Sources.tsx';
import { speaker } from './speak.ts';
import { Start } from './Start.tsx';

/**
 * Экран модуля: режимы и список конструкций → карточка → занятие (вся программа или одна
 * конструкция) или «Я это знаю» → обратно.
 */
type View =
  | { kind: 'home' }
  | { kind: 'card'; id: string }
  | { kind: 'lesson'; mode: LessonMode; focus?: string }
  | { kind: 'know'; c: Construction }
  | { kind: 'sources' };

export function Root({ ctx, start }: { ctx: ModuleContext; start?: LessonMode }) {
  const [view, setView] = useState<View>(
    start ? { kind: 'lesson', mode: start } : { kind: 'home' },
  );
  const [tilesMode, setTilesMode] = useState(false);
  const [list, setList] = useState<ConstructionProgress[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const say = useMemo(() => speaker(ctx, setNotice), [ctx]);
  const pack = packOf(ctx).data;

  useEffect(() => {
    void ctx.core.settings.get<boolean>('tilesMode').then((v) => setTilesMode(v ?? false));
  }, []);

  useEffect(() => {
    if (view.kind !== 'home' && view.kind !== 'card') return;
    void loadHistory(ctx).then((h) => setList(overview(pack.constructions, h, tzOffsetMin(ctx))));
  }, [view.kind]);

  const home = () => setView({ kind: 'home' });
  const changeTiles = (on: boolean) => {
    setTilesMode(on);
    void ctx.core.settings.set('tilesMode', on);
  };

  if (view.kind === 'lesson') {
    const back = view.focus ? () => setView({ kind: 'card', id: view.focus as string }) : home;
    return (
      <LessonView
        ctx={ctx}
        mode={view.mode}
        tilesMode={tilesMode}
        onExit={back}
        {...(view.focus ? { focus: view.focus } : {})}
      />
    );
  }
  if (view.kind === 'know') {
    return (
      <KnowTest
        ctx={ctx}
        construction={view.c}
        onExit={() => setView({ kind: 'card', id: view.c.id })}
      />
    );
  }
  if (view.kind === 'sources') return <Sources constructions={pack.constructions} onBack={home} />;
  if (view.kind === 'card') {
    const i = list.findIndex((p) => p.construction.id === view.id);
    const progress = list[i];
    return (
      <div>
        <button type="button" class={s['link']} data-testid="card-back" onClick={home}>
          ‹ Все конструкции
        </button>
        {notice && <p class={s['meta']}>{notice}</p>}
        {progress && (
          <ConstructionCard
            progress={progress}
            prevTitle={list[i - 1]?.construction.title}
            pack={pack}
            say={say}
            onStudy={(c) => setView({ kind: 'lesson', mode: 'short', focus: c.id })}
            onKnowIt={(c) => setView({ kind: 'know', c })}
          />
        )}
      </div>
    );
  }
  return (
    <div>
      <Start
        constructions={pack.constructions.length}
        tilesMode={tilesMode}
        onTilesMode={changeTiles}
        onStart={(mode) => setView({ kind: 'lesson', mode })}
      />
      {list.length > 0 && (
        <ConstructionList
          list={list}
          onOpen={(c) => setView({ kind: 'card', id: c.id })}
          onSources={() => setView({ kind: 'sources' })}
        />
      )}
    </div>
  );
}
