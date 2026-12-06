import type { Migration, Snapshot } from '@ports/storage';

/**
 * Применить data-функции миграций к снимку данных (бэкап-файлу) — те же функции,
 * что IndexedDB применяет к базе (ADR-0003): логика миграции одна.
 * Структура (хранилища, индексы) снимку не нужна, кроме удаления хранилищ:
 * если миграция удаляет хранилище, его данные из снимка тоже убираются.
 */
export function migrateSnapshot(
  snapshot: Snapshot,
  fromVersion: number,
  toVersion: number,
  migrations: readonly Migration[],
): Snapshot {
  if (fromVersion > toVersion) {
    throw new Error(
      `Данные версии ${fromVersion}, а приложение знает только ${toVersion}: обновите приложение`,
    );
  }
  let out: Snapshot = { ...snapshot };
  for (const m of migrations.filter((x) => x.version > fromVersion && x.version <= toVersion)) {
    if (m.structure) out = applyStoreChanges(out, m);
    for (const [store, fn] of Object.entries(m.data ?? {})) {
      out[store] = (out[store] ?? []).map(fn).filter((r) => r !== null);
    }
  }
  return out;
}

/** Учесть создание и удаление хранилищ миграцией (без настоящей базы). */
function applyStoreChanges(s: Snapshot, m: Migration): Snapshot {
  const out = { ...s };
  m.structure?.({
    createStore: (spec) => {
      out[spec.name] ??= [];
    },
    deleteStore: (name) => {
      delete out[name];
    },
    createIndex: () => {},
    deleteIndex: () => {},
  });
  return out;
}
