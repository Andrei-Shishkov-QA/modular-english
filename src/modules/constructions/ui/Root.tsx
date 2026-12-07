import { useEffect, useState } from 'preact/hooks';
import type { ModuleContext } from '@core/api';
import type { LessonMode } from '../engine/lesson.ts';
import { packOf } from '../runtime.ts';
import { LessonView } from './LessonView.tsx';
import { Start } from './Start.tsx';

/** Экран модуля: выбор режима → занятие → снова выбор. Список конструкций — часть 3. */
export function Root({ ctx }: { ctx: ModuleContext }) {
  const [mode, setMode] = useState<LessonMode | null>(null);
  const [tilesMode, setTilesMode] = useState(false);

  useEffect(() => {
    void ctx.core.settings.get<boolean>('tilesMode').then((v) => setTilesMode(v ?? false));
  }, []);

  const changeTiles = (on: boolean) => {
    setTilesMode(on);
    void ctx.core.settings.set('tilesMode', on);
  };

  if (mode) {
    return <LessonView ctx={ctx} mode={mode} tilesMode={tilesMode} onExit={() => setMode(null)} />;
  }
  return (
    <Start
      constructions={packOf(ctx).data.constructions.length}
      tilesMode={tilesMode}
      onTilesMode={changeTiles}
      onStart={setMode}
    />
  );
}
