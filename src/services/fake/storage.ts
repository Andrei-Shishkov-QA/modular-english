import type {
  DbDefinition,
  IndexSpec,
  Key,
  KeyRange,
  QueryOptions,
  SchemaEditor,
  Snapshot,
  Storage,
  StoreSpec,
  Tx,
} from '@ports/storage';
import { checkRange, compareKeys, inRange, indexKeys, keyAt } from './keys';

/**
 * Хранилище в памяти для тестов ядра: ведёт себя как IndexedDB
 * (ключи, индексы, уникальность, «всё или ничего»), но без браузера.
 * Проходит тот же контрактный тест, что и web-реализация.
 */

interface Table {
  spec: StoreSpec;
  rows: Map<string, { key: Key; value: unknown }>;
}
type State = Map<string, Table>;

const ser = (k: Key) => JSON.stringify(k);

function cloneState(s: State): State {
  const out: State = new Map();
  for (const [name, t] of s) {
    out.set(name, { spec: { ...t.spec, indexes: [...t.spec.indexes] }, rows: new Map(t.rows) });
  }
  return out;
}

function table(s: State, name: string): Table {
  const t = s.get(name);
  if (!t) throw new DOMException(`Нет хранилища ${name}`, 'NotFoundError');
  return t;
}

function select(t: Table, index: string | null, range?: KeyRange): { key: Key; value: unknown }[] {
  checkRange(range);
  const out: { key: Key; pk: Key; value: unknown }[] = [];
  const spec: IndexSpec | undefined =
    index === null ? undefined : t.spec.indexes.find((i) => i.name === index);
  if (index !== null && !spec) throw new DOMException(`Нет индекса ${index}`, 'NotFoundError');
  for (const row of t.rows.values()) {
    const keys = spec ? indexKeys(row.value, spec.keyPath, !!spec.multiEntry) : [row.key];
    for (const k of keys)
      if (inRange(k, range)) out.push({ key: k, pk: row.key, value: row.value });
  }
  out.sort((a, b) => compareKeys(a.key, b.key) || compareKeys(a.pk, b.pk));
  return out;
}

function checkUnique(t: Table, pk: Key, value: unknown): void {
  for (const i of t.spec.indexes.filter((x) => x.unique)) {
    for (const k of indexKeys(value, i.keyPath, !!i.multiEntry)) {
      const clash = select(t, i.name, { lower: k, upper: k }).some(
        (r) => compareKeys(keyAt(r.value, t.spec.keyPath) as Key, pk) !== 0,
      );
      if (clash) throw new DOMException(`Уникальный индекс ${i.name}`, 'ConstraintError');
    }
  }
}

function makeTx(s: State, writable: boolean): Tx {
  const ro = () => {
    if (!writable) throw new DOMException('Транзакция только для чтения', 'ReadOnlyError');
  };
  return {
    get: async <T>(store: string, key: Key) => {
      const row = table(s, store).rows.get(ser(key));
      return (row ? structuredClone(row.value) : undefined) as T | undefined;
    },
    query: async <T>(
      store: string,
      index: string | null,
      range?: KeyRange,
      opts?: QueryOptions,
    ) => {
      let rows = select(table(s, store), index, range).map((r) => r.value);
      if (opts?.reverse) rows = rows.reverse();
      if (opts?.limit !== undefined) rows = rows.slice(0, opts.limit);
      return structuredClone(rows) as T[];
    },
    put: async (store, value) => {
      ro();
      const t = table(s, store);
      const pk = keyAt(value, t.spec.keyPath);
      if (pk === undefined) throw new DOMException('Нет первичного ключа', 'DataError');
      checkUnique(t, pk, value);
      t.rows.set(ser(pk), { key: pk, value: structuredClone(value) });
    },
    delete: async (store, key) => {
      ro();
      table(s, store).rows.delete(ser(key));
    },
  };
}

function makeEditor(s: State): SchemaEditor {
  return {
    createStore(spec) {
      if (s.has(spec.name)) throw new DOMException(`Уже есть ${spec.name}`, 'ConstraintError');
      s.set(spec.name, { spec: { ...spec, indexes: [...spec.indexes] }, rows: new Map() });
    },
    deleteStore: (name) => void s.delete(name),
    createIndex: (store, spec) => void table(s, store).spec.indexes.push(spec),
    deleteIndex(store, name) {
      const t = table(s, store);
      t.spec.indexes = t.spec.indexes.filter((i) => i.name !== name);
    },
  };
}

export interface FakeStorage extends Storage {
  /** Текущая версия схемы (0 — база не создана). */
  readonly version: number;
}

export function createFakeStorage(opts: { persisted?: boolean } = {}): FakeStorage {
  let state: State = new Map();
  let version = 0;
  let opened = false;
  let persisted = opts.persisted ?? false;
  let queue: Promise<unknown> = Promise.resolve();

  /** Транзакции идут строго по очереди; при ошибке состояние откатывается. */
  function transaction<R>(_stores: string[], mode: string, fn: (tx: Tx) => Promise<R>): Promise<R> {
    if (!opened) return Promise.reject(new Error('Хранилище не открыто: сначала open()'));
    const run = async () => {
      const draft = mode === 'readwrite' ? cloneState(state) : state;
      const result = await fn(makeTx(draft, mode === 'readwrite'));
      state = draft;
      return result;
    };
    const p = queue.then(run, run);
    queue = p.catch(() => {});
    return p;
  }

  return {
    get version() {
      return version;
    },
    async open(def: DbDefinition) {
      if (def.version < version) throw new DOMException('База новее приложения', 'VersionError');
      const draft = cloneState(state);
      const tx = makeTx(draft, true);
      for (const m of def.migrations.filter(
        (x) => x.version > version && x.version <= def.version,
      )) {
        m.structure?.(makeEditor(draft));
        for (const [store, fn] of Object.entries(m.data ?? {})) {
          const t = table(draft, store);
          for (const [k, row] of [...t.rows]) {
            const next = fn(structuredClone(row.value));
            if (next === null) t.rows.delete(k);
            else await tx.put(store, next);
          }
        }
      }
      state = draft;
      version = def.version;
      opened = true;
    },
    get: (store, key) => transaction([store], 'readonly', (tx) => tx.get(store, key)),
    query: (store, index, range, o) =>
      transaction([store], 'readonly', (tx) => tx.query(store, index, range, o)),
    transaction,
    exportAll: (userId) =>
      transaction([], 'readonly', async (tx) => {
        const out: Snapshot = {};
        for (const name of state.keys()) {
          const rows = await tx.query<Record<string, unknown>>(name, null);
          out[name] = rows.filter((r) => r['userId'] === userId);
        }
        return out;
      }),
    replaceAll: (userId, snapshot) =>
      transaction([], 'readwrite', async (tx) => {
        const names = [...state.keys()];
        const unknown = Object.keys(snapshot).filter((s) => !names.includes(s));
        if (unknown.length > 0) throw new Error(`Нет хранилищ: ${unknown.join(', ')}`);
        for (const name of names) {
          const t = table(state, name);
          const rows = await tx.query<Record<string, unknown>>(name, null);
          for (const r of rows) {
            if (r['userId'] === userId) await tx.delete(name, keyAt(r, t.spec.keyPath) as Key);
          }
          for (const r of snapshot[name] ?? []) await tx.put(name, r);
        }
      }),
    requestPersistence: async () => (persisted = true),
    isPersisted: async () => persisted,
    estimate: async () => ({ usedBytes: 0, quotaBytes: 0 }),
    async destroy() {
      state = new Map();
      version = 0;
      opened = false;
    },
  };
}
