import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { only, prefixRange, type DbDefinition, type Migration, type Storage } from '@ports/storage';
import { createFakeStorage } from '@services/fake/storage';
import { createWebStorage } from '@services/web/storage';

// Один набор тестов на интерфейс Storage для каждой реализации (ADR-0005):
// web — на fake-indexeddb, fake — в памяти.

const v1: Migration = {
  version: 1,
  description: 'notes + pairs',
  structure(s) {
    s.createStore({
      name: 'notes',
      keyPath: 'id',
      indexes: [
        { name: 'by_user_at', keyPath: ['userId', 'at'] },
        { name: 'by_user_slug', keyPath: ['userId', 'slug'], unique: true },
        { name: 'by_tag', keyPath: 'tags', multiEntry: true },
      ],
    });
    s.createStore({
      name: 'pairs',
      keyPath: ['userId', 'ref'],
      indexes: [{ name: 'by_user_due', keyPath: ['userId', 's.due'] }],
    });
  },
};

const v2: Migration = {
  version: 2,
  description: 'title → name, удалить черновики, индекс по имени',
  structure(s) {
    s.createIndex('notes', { name: 'by_name', keyPath: 'name' });
    s.deleteIndex('notes', 'by_tag');
  },
  data: {
    notes: (r) => {
      const { title, ...rest } = r as { title: string; draft?: boolean };
      return rest.draft ? null : { ...rest, name: title };
    },
  },
};

let n = 0;
const def = (version: number, migrations: Migration[]): DbDefinition => ({
  name: `contract-${n}`,
  version,
  migrations,
});

const note = (id: string, userId: string, at: number, extra: object = {}) => ({
  id,
  userId,
  at,
  slug: id,
  title: `t-${id}`,
  tags: ['a', 'b', 'a'],
  ...extra,
});

const implementations: [string, () => Storage][] = [
  ['fake', () => createFakeStorage()],
  ['web', () => createWebStorage({ storageManager: undefined })],
];

describe.each(implementations)('Storage contract: %s', (_name, make) => {
  let s: Storage;
  beforeEach(async () => {
    n++;
    s = make();
    await s.open(def(1, [v1]));
  });

  const seed = () =>
    s.transaction(['notes', 'pairs'], 'readwrite', async (tx) => {
      await tx.put('notes', note('n1', 'u1', 30));
      await tx.put('notes', note('n2', 'u1', 10));
      await tx.put('notes', note('n3', 'u2', 20));
      await tx.put('pairs', { userId: 'u1', ref: 'x', s: { due: 5 } });
      await tx.put('pairs', { userId: 'u1', ref: 'y', s: { due: 1 } });
    });

  it('до open() — понятная ошибка', async () => {
    await expect(make().get('notes', 'x')).rejects.toThrow('open()');
  });

  it('put/get, замена по ключу, составной первичный ключ, delete', async () => {
    await seed();
    expect(await s.get('notes', 'n1')).toMatchObject({ at: 30 });
    expect(await s.get('pairs', ['u1', 'y'])).toMatchObject({ s: { due: 1 } });
    await s.transaction(['notes'], 'readwrite', async (tx) => {
      await tx.put('notes', note('n1', 'u1', 99));
      await tx.delete('notes', 'n2');
    });
    expect(await s.get('notes', 'n1')).toMatchObject({ at: 99 });
    expect(await s.get('notes', 'n2')).toBeUndefined();
  });

  it('запрос по составному индексу: только свой пользователь, по порядку, limit, reverse', async () => {
    await seed();
    const ids = (rows: { id: string }[]) => rows.map((r) => r.id);
    expect(ids(await s.query('notes', 'by_user_at', prefixRange('u1')))).toEqual(['n2', 'n1']);
    expect(ids(await s.query('notes', 'by_user_at', prefixRange('u1'), { reverse: true }))).toEqual(
      ['n1', 'n2'],
    );
    expect(ids(await s.query('notes', 'by_user_at', prefixRange('u1'), { limit: 1 }))).toEqual([
      'n2',
    ]);
    const due = await s.query<{ ref: string }>('pairs', 'by_user_due', {
      lower: ['u1'],
      upper: ['u1', 3],
    });
    expect(due.map((r) => r.ref)).toEqual(['y']);
    expect(await s.query('notes', null)).toHaveLength(3);
    expect(await s.query('notes', null, { lower: 'n2' })).toHaveLength(2);
    expect(await s.query('notes', null, { upper: 'n2', upperOpen: true })).toHaveLength(1);
  });

  it('multiEntry: запись находится по каждому элементу, без дублей', async () => {
    await seed();
    expect(await s.query('notes', 'by_tag', only('a'))).toHaveLength(3);
  });

  it('уникальный индекс: дубль — ошибка, транзакция откатывается целиком', async () => {
    await seed();
    await expect(
      s.transaction(['notes'], 'readwrite', async (tx) => {
        await tx.put('notes', note('n9', 'u9', 1));
        await tx.put('notes', note('n8', 'u1', 1, { slug: 'n1' }));
      }),
    ).rejects.toThrow();
    expect(await s.get('notes', 'n9')).toBeUndefined();
  });

  it('ошибка внутри транзакции — ничего не записано', async () => {
    await expect(
      s.transaction(['notes'], 'readwrite', async (tx) => {
        await tx.put('notes', note('n1', 'u1', 1));
        throw new Error('стоп');
      }),
    ).rejects.toThrow('стоп');
    expect(await s.query('notes', null)).toEqual([]);
  });

  it('exportAll и replaceAll — по одному пользователю', async () => {
    await seed();
    const snap = await s.exportAll('u1');
    expect(snap['notes']).toHaveLength(2);
    expect(snap['pairs']).toHaveLength(2);
    await s.replaceAll('u1', { notes: [note('n7', 'u1', 7)] });
    expect((await s.query<{ id: string }>('notes', null)).map((r) => r.id)).toEqual(['n3', 'n7']);
    expect(await s.query('pairs', null)).toEqual([]);
    await expect(s.replaceAll('u1', { nope: [] })).rejects.toThrow('nope');
  });

  it('миграция: новая версия меняет структуру и данные, старая версия приложения — ошибка', async () => {
    await s.transaction(['notes'], 'readwrite', async (tx) => {
      await tx.put('notes', note('n1', 'u1', 1));
      await tx.put('notes', note('n2', 'u1', 2, { draft: true }));
    });
    await s.open(def(2, [v1, v2]));
    const rows = await s.query<object>('notes', null);
    expect(rows).toEqual([expect.objectContaining({ id: 'n1', name: 't-n1' })]);
    expect(rows[0]).not.toHaveProperty('title');
    expect(await s.query('notes', 'by_name', only('t-n1'))).toHaveLength(1);
    await expect(s.query('notes', 'by_tag')).rejects.toThrow();
    await expect(s.open(def(1, [v1]))).rejects.toThrow();
  });

  it('ошибка в миграции — база остаётся на старой версии', async () => {
    await s.transaction(['notes'], 'readwrite', (tx) => tx.put('notes', note('n1', 'u1', 1)));
    const bad: Migration = {
      version: 2,
      description: 'падает',
      data: {
        notes: () => {
          throw new Error('плохая миграция');
        },
      },
    };
    await expect(s.open(def(2, [v1, bad]))).rejects.toThrow('плохая миграция');
    await s.open(def(1, [v1]));
    expect(await s.get('notes', 'n1')).toMatchObject({ title: 't-n1' });
  });

  it('просьба не стирать данные и оценка места не падают', async () => {
    expect(typeof (await s.requestPersistence())).toBe('boolean');
    expect(typeof (await s.isPersisted())).toBe('boolean');
    const e = await s.estimate();
    expect(e === null || typeof e.usedBytes === 'number').toBe(true);
  });

  it('destroy стирает всё', async () => {
    await seed();
    await s.destroy();
    await s.open(def(1, [v1]));
    expect(await s.query('notes', null)).toEqual([]);
  });
});

describe('web storage: менеджер хранилища браузера', () => {
  it('persist / persisted / estimate берутся из navigator.storage', async () => {
    const s = createWebStorage({
      storageManager: {
        persist: async () => true,
        persisted: async () => true,
        estimate: async () => ({ usage: 10, quota: 100 }),
      },
    });
    expect(await s.requestPersistence()).toBe(true);
    expect(await s.isPersisted()).toBe(true);
    expect(await s.estimate()).toEqual({ usedBytes: 10, quotaBytes: 100 });
    expect(await createWebStorage({ storageManager: undefined }).estimate()).toBeNull();
  });
});

describe('web storage: соединение закрылось', () => {
  it('другая вкладка удалила базу — следующий запрос переподключается, а не падает', async () => {
    const s = createWebStorage({ storageManager: undefined });
    const name = `reconnect-${n++}`;
    await s.open({ name, version: 1, migrations: [v1] });
    await s.transaction(['notes'], 'readwrite', (tx) => tx.put('notes', note('n1', 'u1', 1)));
    await new Promise<void>((ok, fail) => {
      const r = indexedDB.deleteDatabase(name);
      r.onsuccess = () => ok();
      r.onerror = () => fail(r.error);
    });
    expect(await s.get('notes', 'n1')).toBeUndefined();
    await s.transaction(['notes'], 'readwrite', (tx) => tx.put('notes', note('n2', 'u1', 2)));
    expect(await s.exportAll('u1')).toMatchObject({
      notes: [expect.objectContaining({ id: 'n2' })],
    });
  });
});
