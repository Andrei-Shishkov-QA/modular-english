import { createRequire } from 'node:module';
import { cruise, type ICruiseResult } from 'dependency-cruiser';
import { describe, expect, it } from 'vitest';

// Проверяем сами правила слоёв (ADR-0002): на учебном дереве tests/fixtures/layers
// каждое нарушение должно ловиться, а разрешённые импорты — нет.
const config = createRequire(import.meta.url)('../../.dependency-cruiser.cjs') as {
  forbidden: unknown[];
};

async function violations(): Promise<string[]> {
  const { output } = await cruise(['src'], {
    baseDir: 'tests/fixtures/layers',
    ruleSet: { forbidden: config.forbidden } as never,
    validate: true,
    tsPreCompilationDeps: true,
    doNotFollow: { path: 'node_modules' },
  });
  return (output as ICruiseResult).summary.violations.map(
    (v) => `${v.rule.name}: ${v.from} -> ${v.to}`,
  );
}

describe('правила слоёв (dependency-cruiser)', () => {
  it('ловят каждое нарушение из учебного дерева', async () => {
    const found = await violations();
    const expected = [
      'shared-only-shared: src/shared/a.ts -> src/ui/b.ts',
      'impl-only-ports-shared: src/services/web/w.ts -> src/services/fake/f.ts',
      'core-boundaries: src/core/internal.ts -> src/modules/m1/x.ts',
      'module-not-other-module: src/modules/m1/x.ts -> src/modules/m2/y.ts',
      'module-not-core-internals: src/modules/m1/x.ts -> src/core/internal.ts',
      'module-not-impl-or-app: src/modules/m1/x.ts -> src/services/web/w.ts',
      'module-types-only-from-core-and-ports: src/modules/m1/x.ts -> src/core/api.ts',
    ];
    for (const e of expected) expect(found).toContain(e);
    expect(found.some((v) => v.startsWith('no-circular: src/shared/'))).toBe(true);
  });

  it('не трогают разрешённое: ui → shared, fake → ports (тип)', async () => {
    const found = await violations();
    expect(found.filter((v) => v.includes('src/ui/b.ts -> src/shared/c.ts'))).toEqual([]);
    expect(found.filter((v) => v.includes('src/services/fake/f.ts ->'))).toEqual([]);
  });
});
