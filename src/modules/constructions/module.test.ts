import { describe, expect, it, vi } from 'vitest';
import type { ModuleContext } from '@core/api';
import type { ConstructionsPack } from './engine/pack.ts';
import { manifest } from './manifest';
import { constructionsModule, packSchema } from './module';

const SUBJ = [{ id: 'i', en: 'I', ru: 'я', person: 1, number: 'sg' }];

function ctxWith(data: ConstructionsPack) {
  const warn = vi.fn();
  const ctx = {
    core: { content: { get: () => ({ pack: 'constructions', version: '0.1.0', data }) } },
    log: { warn, error: vi.fn() },
  } as unknown as ModuleContext;
  return { ctx, warn };
}

describe('модуль конструкций: каркас', () => {
  it('манифест лениво загружает модуль', async () => {
    expect(manifest.id).toBe('constructions');
    expect(await manifest.load?.()).toBe(constructionsModule);
  });

  it('схема пакета: та же проверка, что в CI', () => {
    const ok = packSchema.parse([{ path: 'grammar/subjects.json', data: SUBJ }]);
    expect(ok.ok && ok.data.subjects).toHaveLength(1);
    const bad = packSchema.parse([{ path: 'grammar/subjects.json', data: [{ id: 'x' }] }]);
    expect(bad.ok).toBe(false);
  });

  it('пустой пакет — предупреждение в журнал; экран-заглушка ставится и убирается', async () => {
    const data = packSchema.parse([]);
    if (!data.ok) throw new Error('пакет');
    const { ctx, warn } = ctxWith(data.data);
    await constructionsModule.init(ctx);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('R-01'));
    const target = document.createElement('div');
    const unmount = constructionsModule.mount(target, ctx, {});
    expect(target.textContent).toContain('Конструкций в пакете: 0');
    unmount();
    expect(target.childElementCount).toBe(0);
  });
});
