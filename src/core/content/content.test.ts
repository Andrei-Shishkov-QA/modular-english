import { describe, expect, it } from 'vitest';
import type { ContentFile, ContentSchema } from '../api';
import { bundledPacks } from './bundled';
import { groupByPack, loadPack, sourceFromLoaders, type PackSource } from './content';

const files = (version: unknown = '1.2.3', pack = 'p'): ContentFile[] => [
  { path: 'pack.json', data: { pack, version } },
  { path: 'a1/x.json', data: { n: 1 } },
];
const src = (f: () => Promise<ContentFile[]>): PackSource => ({ p: f });

describe('загрузка пакета контента', () => {
  it('без схемы — файлы как есть, версия из pack.json', async () => {
    const r = await loadPack(
      'p',
      src(async () => files()),
    );
    expect(r).toEqual({ ok: true, pack: { pack: 'p', version: '1.2.3', data: files() } });
  });

  it('схема модуля превращает файлы в данные или возвращает ошибки', async () => {
    const good: ContentSchema<number> = { parse: (f) => ({ ok: true, data: f.length }) };
    const bad: ContentSchema<number> = { parse: () => ({ ok: false, errors: ['плохо'] }) };
    expect(
      await loadPack(
        'p',
        src(async () => files()),
        good,
      ),
    ).toMatchObject({
      ok: true,
      pack: { data: 2 },
    });
    expect(
      await loadPack(
        'p',
        src(async () => files()),
        bad,
      ),
    ).toEqual({
      ok: false,
      errors: ['плохо'],
    });
  });

  it.each([
    ['нет пакета', 'other', async () => files()],
    ['не загрузился', 'p', async () => Promise.reject(new Error('сеть'))],
    ['нет pack.json', 'p', async () => [{ path: 'a1/x.json', data: {} }]],
    ['чужое имя', 'p', async () => files('1.0.0', 'q')],
    ['версия не 1.2.3', 'p', async () => files('v1')],
    ['версия не строка', 'p', async () => files(1)],
  ] as const)('ошибка: %s', async (_, name, read) => {
    const r = await loadPack(name, src(read as () => Promise<ContentFile[]>));
    expect(r.ok).toBe(false);
  });
});

describe('пакеты из бандла', () => {
  it('пути раскладываются по пакетам; schema — не пакет', () => {
    const g = groupByPack({
      '../../../content/constructions/pack.json': 1,
      '../../../content/constructions/grammar/subjects.json': 2,
      '../../../content/schema/construction.schema.json': 3,
      '../../../content/README.md': 4,
    });
    expect(Object.keys(g)).toEqual(['constructions']);
    expect([...(g['constructions']?.keys() ?? [])]).toEqual(['pack.json', 'grammar/subjects.json']);
  });

  it('файлы читаются по порядку путей', async () => {
    const s = sourceFromLoaders({
      '/content/p/b.json': async () => 'b',
      '/content/p/a.json': async () => 'a',
    });
    expect(await s['p']?.()).toEqual([
      { path: 'a.json', data: 'a' },
      { path: 'b.json', data: 'b' },
    ]);
  });

  it('настоящий пакет конструкций собран в приложение', async () => {
    const r = await loadPack('constructions', bundledPacks());
    expect(r.ok).toBe(true);
    if (r.ok) {
      const paths = (r.pack.data as ContentFile[]).map((f) => f.path);
      expect(paths).toContain('grammar/subjects.json');
      expect(paths.some((p) => p.startsWith('schema/'))).toBe(false);
    }
  });
});
