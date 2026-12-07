import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { only, prefixRange, type Migration, type Storage } from '@ports/storage';
import { createFakeStorage } from '@services/fake/storage';
import { createWebStorage } from '@services/web/storage';
import { migrateSnapshot } from './migrate';
import { sessionSchema } from './records';
import { DB_DEFINITION, IDX, MIGRATIONS, SCHEMA_VERSION, STORES } from './schema';

// Каждая миграция обязана иметь тест (ADR-0003, ADR-0007).

const U = 'user-1';
let n = 0;

const storages: [string, () => Storage][] = [
  ['fake', () => createFakeStorage()],
  ['web (fake-indexeddb)', () => createWebStorage({ storageManager: undefined })],
];

describe('список миграций', () => {
  it('версии идут подряд с 1, версия схемы = последняя', () => {
    expect(MIGRATIONS.map((m) => m.version)).toEqual(
      Array.from({ length: MIGRATIONS.length }, (_, i) => i + 1),
    );
    expect(SCHEMA_VERSION).toBe(MIGRATIONS.length);
    expect(DB_DEFINITION.version).toBe(SCHEMA_VERSION);
    for (const m of MIGRATIONS) expect(m.description.length).toBeGreaterThan(5);
  });
});

describe.each(storages)('миграция v1 (начальная схема): %s', (_name, make) => {
  it('создаёт 5 хранилищ и все индексы ADR-0003', async () => {
    const s = make();
    await s.open({ ...DB_DEFINITION, name: `mig-v1-${n++}` });
    await s.transaction(Object.values(STORES), 'readwrite', async (tx) => {
      await tx.put(STORES.items, {
        id: 'i1',
        userId: U,
        enKey: 'check',
        updatedAt: 1,
        ruKeys: ['проверить', 'сверить'],
      });
      await tx.put(STORES.knowledge, {
        userId: U,
        itemRef: 'cx:a',
        status: 'new',
        fsrs: { due: 5 },
      });
      await tx.put(STORES.attempts, {
        id: 'a1',
        userId: U,
        answeredAt: 2,
        itemRef: 'cx:a',
        promptKey: 'p',
        sessionId: 's1',
      });
      await tx.put(STORES.sessions, { id: 's1', userId: U, startedAt: 1 });
      await tx.put(STORES.settings, { id: 'device:x', userId: null, value: 1 });
    });
    const q = (store: string, index: string, range = prefixRange(U)) =>
      s.query(store, index, range);
    expect(await q(STORES.items, IDX.itemsByEnKey)).toHaveLength(1);
    expect(await q(STORES.items, IDX.itemsByUpdated)).toHaveLength(1);
    expect(await s.query(STORES.items, IDX.itemsByRuKey, only('сверить'))).toHaveLength(1);
    expect(await q(STORES.knowledge, IDX.knowledgeByDue)).toHaveLength(1);
    expect(await q(STORES.knowledge, IDX.knowledgeByStatus)).toHaveLength(1);
    expect(await q(STORES.attempts, IDX.attemptsByAnswered)).toHaveLength(1);
    expect(await q(STORES.attempts, IDX.attemptsByItem)).toHaveLength(1);
    expect(await q(STORES.attempts, IDX.attemptsByPrompt)).toHaveLength(1);
    expect(await s.query(STORES.attempts, IDX.attemptsBySession, only('s1'))).toHaveLength(1);
    expect(await q(STORES.sessions, IDX.sessionsByStarted)).toHaveLength(1);
    expect(await s.get(STORES.settings, 'device:x')).toMatchObject({ value: 1 });
  });

  it('словарь: одно английское слово у пользователя — одна запись (C-62)', async () => {
    const s = make();
    await s.open({ ...DB_DEFINITION, name: `mig-v1-${n++}` });
    const put = (id: string, userId: string) =>
      s.transaction([STORES.items], 'readwrite', (tx) =>
        tx.put(STORES.items, { id, userId, enKey: 'check', updatedAt: 1, ruKeys: [] }),
      );
    await put('i1', U);
    await put('i2', 'other-user');
    await expect(put('i3', U)).rejects.toThrow();
  });
});

describe.each(storages)('миграция v2 (слоты по угаданной части речи): %s', (_name, make) => {
  it('слова из v0.0.4 без подтверждения получают слоты; подтверждённые не трогаются; бэкап — так же', async () => {
    const s = make();
    const name = `mig-v2-${n++}`;
    const item = (id: string, pos: string | null, posStatus: string, slotTags: string[]) => ({
      id,
      userId: U,
      enKey: id,
      updatedAt: 1,
      ruKeys: [],
      pos,
      posStatus,
      slotTags,
    });
    await s.open({ name, version: 1, migrations: MIGRATIONS.slice(0, 1) });
    await s.transaction([STORES.items], 'readwrite', async (tx) => {
      await tx.put(STORES.items, item('noun', 'noun', 'suggested', []));
      await tx.put(STORES.items, item('verb', 'verb', 'unknown', []));
      await tx.put(STORES.items, item('adj', 'adj', 'suggested', []));
      await tx.put(STORES.items, item('none', null, 'unknown', []));
      await tx.put(STORES.items, item('mine', 'noun', 'confirmed', ['noun_phrase']));
    });
    const old = await s.exportAll(U);
    await s.open({ name, version: 2, migrations: MIGRATIONS.slice(0, 2) });
    const tags = async () =>
      Object.fromEntries(
        (await s.query<{ id: string; slotTags: string[] }>(STORES.items, null)).map((i) => [
          i.id,
          i.slotTags,
        ]),
      );
    expect(await tags()).toEqual({
      adj: [],
      mine: ['noun_phrase'],
      none: [],
      noun: ['noun_phrase'],
      verb: ['verb_phrase'],
    });
    expect(migrateSnapshot(old, 1, 2, MIGRATIONS)).toEqual(await s.exportAll(U));
  });
});

describe.each(storages)('миграция v3 (режим занятия review): %s', (_name, make) => {
  it('старые сессии не меняются ни в базе, ни в бэкапе; новый режим проходит проверку записи', async () => {
    const s = make();
    const name = `mig-v3-${n++}`;
    const session = { id: 's1', userId: U, startedAt: 1, mode: 'short' };
    await s.open({ name, version: 2, migrations: MIGRATIONS.slice(0, 2) });
    await s.transaction([STORES.sessions], 'readwrite', (tx) => tx.put(STORES.sessions, session));
    const old = await s.exportAll(U);
    await s.open({ name, version: 3, migrations: MIGRATIONS.slice(0, 3) });
    expect(await s.query(STORES.sessions, null)).toEqual([session]);
    expect(migrateSnapshot(old, 2, 3, MIGRATIONS)).toEqual(await s.exportAll(U));
    expect(sessionSchema.shape.mode.options).toContain('review');
  });
});

/**
 * Механизм миграций на учебной миграции v2: те же data-функции применяются
 * к базе и к старому бэкапу и дают одинаковый результат.
 */
const vX2: Migration = {
  version: 2,
  description: 'учебная: sessions.mode → sessions.length, удалить пустые словари',
  structure(s) {
    s.createStore({ name: 'extra', keyPath: 'id', indexes: [] });
  },
  data: {
    sessions: (r) => {
      const { mode, ...rest } = r as { mode: string };
      return { ...rest, length: mode === 'short' ? 5 : 10 };
    },
    items: (r) => ((r as { en: string }).en === '' ? null : r),
  },
};
const vX3: Migration = {
  version: 3,
  description: 'учебная: удалить хранилище extra',
  structure: (s) => s.deleteStore('extra'),
};

describe.each(storages)('механизм миграций: %s', (_name, make) => {
  it('база версии 1 открывается версией 3; бэкап версии 1 мигрирует так же', async () => {
    const s = make();
    const name = `mig-chain-${n++}`;
    await s.open({ name, version: 1, migrations: MIGRATIONS.slice(0, 1) });
    await s.transaction([STORES.sessions, STORES.items], 'readwrite', async (tx) => {
      await tx.put(STORES.sessions, { id: 's1', userId: U, startedAt: 1, mode: 'short' });
      await tx.put(STORES.items, {
        id: 'i1',
        userId: U,
        enKey: 'a',
        en: 'a',
        updatedAt: 1,
        ruKeys: [],
      });
      await tx.put(STORES.items, {
        id: 'i2',
        userId: U,
        enKey: 'b',
        en: '',
        updatedAt: 1,
        ruKeys: [],
      });
    });
    const oldBackup = await s.exportAll(U);

    await s.open({ name, version: 3, migrations: [MIGRATIONS[0] as Migration, vX2, vX3] });
    const fromDb = await s.exportAll(U);
    const fromFile = migrateSnapshot(oldBackup, 1, 3, [MIGRATIONS[0] as Migration, vX2, vX3]);

    expect(fromDb[STORES.sessions]).toEqual([{ id: 's1', userId: U, startedAt: 1, length: 5 }]);
    expect(fromDb[STORES.items]).toHaveLength(1);
    expect(fromDb['extra']).toBeUndefined();
    expect(fromFile).toEqual(fromDb);
  });
});

describe('migrateSnapshot', () => {
  it('файл новее приложения — ошибка «обновите приложение»', () => {
    expect(() => migrateSnapshot({}, 3, 1, MIGRATIONS)).toThrow('обновите приложение');
  });

  it('та же версия — без изменений; хранилища создаются пустыми', () => {
    const snap = { sessions: [{ id: 's' }] };
    expect(migrateSnapshot(snap, 1, 1, MIGRATIONS)).toEqual(snap);
    expect(migrateSnapshot({}, 1, 2, [MIGRATIONS[0] as Migration, vX2])).toEqual({
      extra: [],
      sessions: [],
      items: [],
    });
  });
});
