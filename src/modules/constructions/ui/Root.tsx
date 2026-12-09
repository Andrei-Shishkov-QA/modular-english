import { useEffect, useState } from 'preact/hooks';
import type { ModuleContext } from '@core/api';
import type { Construction } from '../content-schema.ts';
import type { LessonMode } from '../engine/lesson.ts';
import { overview, type ConstructionProgress } from '../engine/overview.ts';
import { loadHistory, packOf, tzOffsetMin } from '../runtime.ts';
import { ConstructionList } from './ConstructionList.tsx';
import { KnowTest } from './KnowTest.tsx';
import { LessonView } from './LessonView.tsx';
import { Sources } from './Sources.tsx';
import { Start } from './Start.tsx';

/** Экран модуля: режимы и список конструкций → занятие или «Я это знаю» → обратно. */
type View =
  | { kind: 'home' }
  | { kind: 'lesson'; mode: LessonMode }
  | { kind: 'know'; c: Construction }
  | { kind: 'sources' };

export function Root({ ctx, start }: { ctx: ModuleContext; start?: LessonMode }) {
  const [view, setView] = useState<View>(
    start ? { kind: 'lesson', mode: start } : { kind: 'home' },
  );
  const [tilesMode, setTilesMode] = useState(false);
  const [list, setList] = useState<ConstructionProgress[]>([]);
  const pack = packOf(ctx).data;

  useEffect(() => {
    void ctx.core.settings.get<boolean>('tilesMode').then((v) => setTilesMode(v ?? false));
  }, []);

  useEffect(() => {
    if (view.kind !== 'home') return;
    void loadHistory(ctx).then((h) => setList(overview(pack.constructions, h, tzOffsetMin(ctx))));
  }, [view.kind]);

  const home = () => setView({ kind: 'home' });
  const changeTiles = (on: boolean) => {
    setTilesMode(on);
    void ctx.core.settings.set('tilesMode', on);
  };

  if (view.kind === 'lesson') {
    return <LessonView ctx={ctx} mode={view.mode} tilesMode={tilesMode} onExit={home} />;
  }
  if (view.kind === 'know') return <KnowTest ctx={ctx} construction={view.c} onExit={home} />;
  if (view.kind === 'sources') return <Sources constructions={pack.constructions} onBack={home} />;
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
          onKnowIt={(c) => setView({ kind: 'know', c })}
          onSources={() => setView({ kind: 'sources' })}
        />
      )}
    </div>
  );
}
