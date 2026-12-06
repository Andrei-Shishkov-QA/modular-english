/**
 * Порт хранилища (ADR-0003, ADR-0005). Сейчас — IndexedDB, потом — SQLite в нативной оболочке.
 * Порт ничего не знает о схеме приложения: хранилища, индексы и миграции описывает ядро
 * и передаёт в `open()`.
 */

export type KeyPart = string | number;
export type Key = KeyPart | KeyPart[];

/**
 * Диапазон ключей, как в IndexedDB. Порядок: числа < строки < массивы;
 * массивы сравниваются поэлементно. Все записи пользователя по составному
 * индексу [userId, …] — это `prefixRange(userId)`.
 */
export interface KeyRange {
  lower?: Key;
  upper?: Key;
  lowerOpen?: boolean;
  upperOpen?: boolean;
}

export const only = (key: Key): KeyRange => ({ lower: key, upper: key });

/** Все ключи-массивы, которые начинаются с `parts`. `[]` больше любого числа и строки. */
export const prefixRange = (...parts: KeyPart[]): KeyRange => ({
  lower: parts,
  upper: [...parts, [] as unknown as KeyPart],
});

export interface QueryOptions {
  limit?: number;
  reverse?: boolean;
}

export interface IndexSpec {
  name: string;
  /** Путь к полю: 'userId', 'fsrs.due' или составной ['userId', 'fsrs.due']. */
  keyPath: string | string[];
  unique?: boolean;
  /** Для массива — по индексу на каждый элемент (ruKeys). */
  multiEntry?: boolean;
}

export interface StoreSpec {
  name: string;
  keyPath: string | string[];
  indexes: IndexSpec[];
}

/** Что миграция может сделать со структурой (только создание и удаление). */
export interface SchemaEditor {
  createStore(spec: StoreSpec): void;
  deleteStore(name: string): void;
  createIndex(store: string, spec: IndexSpec): void;
  deleteIndex(store: string, name: string): void;
}

/**
 * Миграция (ADR-0003): `structure` меняет хранилища и индексы,
 * `data` — чистые функции «запись версии N-1 → запись версии N» (`null` — удалить).
 * Те же `data` применяются к старому бэкап-файлу.
 */
export interface Migration {
  version: number;
  description: string;
  structure?: (s: SchemaEditor) => void;
  data?: Record<string, (record: unknown) => unknown>;
}

export interface DbDefinition {
  name: string;
  version: number;
  migrations: readonly Migration[];
}

/** Операции внутри транзакции. Внутри `fn` ждать можно только эти операции. */
export interface Tx {
  get<T>(store: string, key: Key): Promise<T | undefined>;
  /** `index: null` — по первичному ключу. Без `range` — все записи. */
  query<T>(
    store: string,
    index: string | null,
    range?: KeyRange,
    opts?: QueryOptions,
  ): Promise<T[]>;
  /** Вставить или заменить (по первичному ключу). Нарушение уникального индекса — ошибка. */
  put(store: string, value: unknown): Promise<void>;
  delete(store: string, key: Key): Promise<void>;
}

/** Все записи одного пользователя по хранилищам — для бэкапа. */
export type Snapshot = Record<string, unknown[]>;

export interface Storage {
  /** Открыть базу; если версия выросла — применить миграции одной транзакцией. */
  open(def: DbDefinition): Promise<void>;
  get<T>(store: string, key: Key): Promise<T | undefined>;
  query<T>(
    store: string,
    index: string | null,
    range?: KeyRange,
    opts?: QueryOptions,
  ): Promise<T[]>;
  /** Всё или ничего: если `fn` бросила ошибку, изменения отменяются. */
  transaction<R>(
    stores: string[],
    mode: 'readonly' | 'readwrite',
    fn: (tx: Tx) => Promise<R>,
  ): Promise<R>;
  /** Записи, у которых `userId` равен заданному, из всех хранилищ. */
  exportAll(userId: string): Promise<Snapshot>;
  /** Одной транзакцией: удалить все записи пользователя и записать снимок. */
  replaceAll(userId: string, snapshot: Snapshot): Promise<void>;
  /** Просьба к браузеру не стирать данные (C-73). */
  requestPersistence(): Promise<boolean>;
  isPersisted(): Promise<boolean>;
  estimate(): Promise<{ usedBytes: number; quotaBytes: number } | null>;
  /** Удалить базу целиком (кнопка «Стереть данные на устройстве»). */
  destroy(): Promise<void>;
}

/** Значение поля по пути 'a.b'. */
export function valueAtPath(obj: unknown, path: string): unknown {
  let cur: unknown = obj;
  for (const part of path.split('.')) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}
