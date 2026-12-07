import type { ContentSchema, LearningModule, ModuleContext } from '@core/api';
import { readPack, type ConstructionsPack } from './engine/pack.ts';
import { validatePack } from './engine/validate.ts';

/**
 * Модуль конструкций (ADR-0004, ADR-0014). Шаг 6, часть 1: контент и состояние;
 * занятие и экраны — части 2 и 3.
 */

/** Схема пакета: та же проверка, что в CI (validate-content); ошибка — модуль неактивен. */
export const packSchema: ContentSchema<ConstructionsPack> = {
  parse(files) {
    const report = validatePack(files);
    if (report.errors.length > 0) return { ok: false, errors: report.errors };
    return { ok: true, data: readPack(files).pack };
  },
};

/** Пакет текущего модуля из контекста. */
export const packOf = (ctx: ModuleContext) =>
  ctx.core.content.get<ConstructionsPack>('constructions');

export const constructionsModule: LearningModule = {
  contentSchema: packSchema,

  async init(ctx) {
    const { data, version } = packOf(ctx);
    if (data.constructions.length === 0) {
      ctx.log.warn(`constructions ${version}: конструкций в пакете пока нет (ждём R-01)`);
    }
  },

  mount(target, ctx) {
    const { data } = packOf(ctx);
    const p = target.ownerDocument.createElement('p');
    p.dataset['testid'] = 'constructions-placeholder';
    p.textContent = `Конструкций в пакете: ${data.constructions.length}. Занятие появится в v0.1.0.`;
    target.replaceChildren(p);
    return () => target.replaceChildren();
  },
};
