import type { ContentSchema, LearningModule } from '@core/api';
import { h, render } from 'preact';
import { packOf } from './runtime.ts';
import { LegacyRoot } from './ui/LegacyRoot.tsx';
import { Root } from './ui/Root.tsx';
import { readPack, type ConstructionsPack } from './engine/pack.ts';
import { validatePack } from './engine/validate.ts';
import type { LessonMode } from './engine/lesson.ts';

const MODES: readonly LessonMode[] = ['normal', 'short', 'review'];
const lessonMode = (m: unknown): LessonMode | undefined => MODES.find((x) => x === m);

/**
 * Модуль конструкций (ADR-0004, ADR-0014, ADR-0015): пакет контента, занятие и экраны.
 */

/** Схема пакета: та же проверка, что в CI (validate-content); ошибка — модуль неактивен. */
export const packSchema: ContentSchema<ConstructionsPack> = {
  parse(files) {
    const report = validatePack(files);
    if (report.errors.length > 0) return { ok: false, errors: report.errors };
    return { ok: true, data: readPack(files).pack };
  },
};

export const constructionsModule: LearningModule = {
  contentSchema: packSchema,

  async init(ctx) {
    const { data, version } = packOf(ctx);
    if (data.constructions.length === 0) {
      ctx.log.warn(`constructions ${version}: конструкций в пакете пока нет (ждём R-01)`);
    }
  },

  mount(target, ctx, params) {
    // С главной можно сразу открыть занятие: { view: 'lesson', mode: 'normal' | 'short' | 'review' }.
    const mode = params.view === 'lesson' ? lessonMode(params['mode']) : undefined;
    // { legacy: true } — замороженный генератор заданий (ADR-0023), только для его тестов.
    const view = params['legacy'] === true ? LegacyRoot : Root;
    render(h(view, { ctx, ...(mode ? { start: mode } : {}) }), target);
    return () => render(null, target);
  },
};
