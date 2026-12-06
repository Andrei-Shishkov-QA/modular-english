import { deleteDB, openDB, type IDBPDatabase, type IDBPTransaction } from 'idb';
import type {
  DbDefinition,
  IndexSpec,
  Key,
  KeyRange,
  Migration,
  QueryOptions,
  SchemaEditor,
  Snapshot,
  Storage,
  StoreSpec,
  Tx,
} from '@ports/storage';

type Db = IDBPDatabase<unknown>;
// Тип «readwrite» — чтобы TS видел put/delete; для чтения транзакция открывается как readonly.
type AnyTx = IDBPTransaction<unknown, string[], 'readwrite'>;
type UpgradeTx = IDBPTransaction<unknown, string[], 'versionchange'>;

interface Deps {
  /** Менеджер хранилища браузера (navigator.storage) — подменяется в тестах. */
  storageManager?: Pick<StorageManager, 'persist' | 'persisted' | 'estimate'> | undefined;
}

function toIdbRange(r: KeyRange | undefined): IDBKeyRange | undefined {
  if (!r) return undefined;
  const { lower, upper } = r;
  if (lower !== undefined && upper !== undefined) {
    return IDBKeyRange.bound(lower, upper, !!r.lowerOpen, !!r.upperOpen);
  }
  if (lower !== undefined) return IDBKeyRange.lowerBound(lower, !!r.lowerOpen);
  if (upper !== undefined) return IDBKeyRange.upperBound(upper, !!r.upperOpen);
  return undefined;
}

function indexParams(spec: IndexSpec): IDBIndexParameters {
  return { unique: !!spec.unique, multiEntry: !!spec.multiEntry };
}

async function runQuery<T>(
  t: AnyTx,
  store: string,
  index: string | null,
  range: KeyRange | undefined,
  opts: QueryOptions | undefined,
): Promise<T[]> {
  const os = t.objectStore(store);
  const source = index === null ? os : os.index(index);
  const r = toIdbRange(range);
  if (!opts?.reverse) return (await source.getAll(r, opts?.limit)) as T[];
  const out: T[] = [];
  let cursor = await source.openCursor(r, 'prev');
  while (cursor && (opts.limit === undefined || out.length < opts.limit)) {
    out.push(cursor.value as T);
    cursor = await cursor.continue();
  }
  return out;
}

function makeTx(t: AnyTx): Tx {
  return {
    get: async <T>(store: string, key: Key) =>
      (await t.objectStore(store).get(key)) as T | undefined,
    query: (store, index, range, opts) => runQuery(t, store, index, range, opts),
    put: async (store, value) => {
      await t.objectStore(store).put(value);
    },
    delete: async (store, key) => {
      await t.objectStore(store).delete(key);
    },
  };
}

function editor(db: Db, t: UpgradeTx): SchemaEditor {
  return {
    createStore(spec: StoreSpec) {
      const os = db.createObjectStore(spec.name, { keyPath: spec.keyPath });
      for (const i of spec.indexes) os.createIndex(i.name, i.keyPath, indexParams(i));
    },
    deleteStore: (name) => db.deleteObjectStore(name),
    createIndex: (store, spec) => {
      t.objectStore(store).createIndex(spec.name, spec.keyPath, indexParams(spec));
    },
    deleteIndex: (store, name) => t.objectStore(store).deleteIndex(name),
  };
}

/** Применить data-функции миграции ко всем записям хранилища (внутри транзакции обновления). */
async function migrateStore(t: AnyTx, store: string, fn: (r: unknown) => unknown): Promise<void> {
  let cursor = await t.objectStore(store).openCursor();
  while (cursor) {
    const next = fn(cursor.value);
    if (next === null) await cursor.delete();
    else await cursor.update(next);
    cursor = await cursor.continue();
  }
}

async function upgrade(db: Db, t: UpgradeTx, migrations: readonly Migration[]): Promise<void> {
  for (const m of migrations) {
    m.structure?.(editor(db, t));
    for (const [store, fn] of Object.entries(m.data ?? {})) {
      await migrateStore(t as unknown as AnyTx, store, fn);
    }
  }
}

/** Хранилище для браузера: IndexedDB через idb (ADR-0005). */
export function createWebStorage(deps: Deps = {}): Storage {
  const manager = 'storageManager' in deps ? deps.storageManager : globalThis.navigator?.storage;
  let db: Db | undefined;
  let def: DbDefinition | undefined;

  async function openWith(d: DbDefinition): Promise<Db> {
    let failure: unknown;
    const opened = await openDB(d.name, d.version, {
      upgrade(udb, oldVersion, newVersion, t) {
        const pending = d.migrations.filter(
          (m) => m.version > oldVersion && m.version <= (newVersion ?? d.version),
        );
        t.done.catch(() => {}); // при отмене отдаём ошибку миграции, а не AbortError
        upgrade(udb, t as unknown as UpgradeTx, pending).catch((e: unknown) => {
          failure = e;
          t.abort();
        });
      },
      blocking() {
        // Другая вкладка обновляет или удаляет базу — уступаем; при следующем запросе откроем снова.
        opened.close();
        if (db === opened) db = undefined;
      },
      terminated() {
        // Браузер сам закрыл соединение (Safari делает это, когда приложение уходит в фон).
        if (db === opened) db = undefined;
      },
    }).catch((e: unknown) => {
      throw failure ?? e;
    });
    return opened;
  }

  /** Живое соединение: если браузер его закрыл — открыть заново. */
  async function connect(): Promise<Db> {
    if (db) return db;
    if (!def) throw new Error('Хранилище не открыто: сначала open()');
    db = await openWith(def);
    return db;
  }

  /** Начать транзакцию; если соединение «закрывается» — переподключиться и повторить один раз. */
  async function begin(stores: string[] | 'all', mode: IDBTransactionMode): Promise<AnyTx> {
    for (let attempt = 0; ; attempt++) {
      const d = await connect();
      const names = stores === 'all' ? Array.from(d.objectStoreNames) : stores;
      try {
        return d.transaction(names, mode) as unknown as AnyTx;
      } catch (e) {
        if (attempt > 0 || (e as DOMException).name !== 'InvalidStateError') throw e;
        db = undefined;
      }
    }
  }

  async function run<R>(t: AnyTx, fn: () => Promise<R>): Promise<R> {
    const done = t.done;
    done.catch(() => {}); // при отмене ошибку отдаём из fn, а не отсюда
    try {
      const result = await fn();
      await done;
      return result;
    } catch (e) {
      try {
        t.abort();
      } catch {
        // транзакция уже завершилась сама
      }
      throw e;
    }
  }

  async function transaction<R>(
    stores: string[] | 'all',
    mode: IDBTransactionMode,
    fn: (tx: Tx, t: AnyTx) => Promise<R>,
  ): Promise<R> {
    const t = await begin(stores, mode);
    return run(t, () => fn(makeTx(t), t));
  }

  return {
    async open(d: DbDefinition) {
      db?.close();
      db = undefined;
      def = d;
      db = await openWith(d);
    },
    get: (store, key) => transaction([store], 'readonly', (tx) => tx.get(store, key)),
    query: (store, index, range, opts) =>
      transaction([store], 'readonly', (tx) => tx.query(store, index, range, opts)),
    transaction: (stores, mode, fn) => transaction(stores, mode, (tx) => fn(tx)),
    exportAll: (userId) =>
      transaction('all', 'readonly', async (tx, t) => {
        const out: Snapshot = {};
        for (const s of Array.from(t.objectStoreNames)) {
          const rows = await tx.query<Record<string, unknown>>(s, null);
          out[s] = rows.filter((r) => r['userId'] === userId);
        }
        return out;
      }),
    replaceAll: (userId, snapshot) =>
      transaction('all', 'readwrite', async (_tx, t) => {
        const stores = Array.from(t.objectStoreNames);
        const unknown = Object.keys(snapshot).filter((s) => !stores.includes(s));
        if (unknown.length > 0) throw new Error(`Нет хранилищ: ${unknown.join(', ')}`);
        for (const s of stores) {
          let cursor = await t.objectStore(s).openCursor();
          while (cursor) {
            if ((cursor.value as Record<string, unknown>)['userId'] === userId) {
              await cursor.delete();
            }
            cursor = await cursor.continue();
          }
          for (const r of snapshot[s] ?? []) await t.objectStore(s).put(r);
        }
      }),
    requestPersistence: async () => (await manager?.persist?.()) ?? false,
    isPersisted: async () => (await manager?.persisted?.()) ?? false,
    async estimate() {
      const e = await manager?.estimate?.();
      return e ? { usedBytes: e.usage ?? 0, quotaBytes: e.quota ?? 0 } : null;
    },
    async destroy() {
      const name = def?.name;
      db?.close();
      db = undefined;
      def = undefined;
      if (name) await deleteDB(name);
    },
  };
}
