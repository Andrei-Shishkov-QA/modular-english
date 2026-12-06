import { z } from 'zod';
import type { Migration, Snapshot } from '@ports/storage';
import type { CoreDeps } from '../context';
import { migrateSnapshot } from '../storage/migrate';
import { MIGRATIONS, RECORD_SCHEMAS, SCHEMA_VERSION, STORES } from '../storage/schema';

/**
 * Бэкап в файл и восстановление (правило 5, ADR-0003): данные одного пользователя
 * и его настройки, без настроек устройства и без контента. Старый файл
 * мигрируется теми же функциями, что и база.
 */

export const BACKUP_FORMAT = 'modular-english-backup';
export const BACKUP_FORMAT_VERSION = 1;

const envelopeSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  formatVersion: z.number().int().positive(),
  schemaVersion: z.number().int().positive(),
  appVersion: z.string(),
  exportedAt: z.number(),
  deviceId: z.string(),
  userId: z.string().min(1),
  data: z.record(z.string(), z.array(z.unknown())),
});

export type Counts = Record<keyof typeof STORES, number>;

export interface ParsedBackup {
  userId: string;
  exportedAt: number;
  appVersion: string;
  /** Версия схемы в файле — до миграции. */
  schemaVersion: number;
  snapshot: Snapshot;
  counts: Counts;
}

/** Ошибка с понятным пользователю текстом. */
export class BackupError extends Error {
  override name = 'BackupError';
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Имя файла по местной дате: modular-english-backup-ГГГГ-ММ-ДД.json */
export function backupFileName(at: number): string {
  const d = new Date(at);
  return `${BACKUP_FORMAT}-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
}

export function countSnapshot(s: Snapshot): Counts {
  const n = (k: string) => s[k]?.length ?? 0;
  return {
    items: n(STORES.items),
    knowledge: n(STORES.knowledge),
    attempts: n(STORES.attempts),
    sessions: n(STORES.sessions),
    settings: n(STORES.settings),
  };
}

export async function exportBackup(deps: CoreDeps, userId: string) {
  const exportedAt = deps.clock.now();
  const data = await deps.storage.exportAll(userId);
  const file = {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    schemaVersion: SCHEMA_VERSION,
    appVersion: deps.appVersion,
    exportedAt,
    deviceId: deps.deviceId,
    userId,
    data,
  };
  return {
    fileName: backupFileName(exportedAt),
    text: JSON.stringify(file),
    counts: countSnapshot(data),
  };
}

/**
 * Разобрать и проверить файл: формат, версия, миграция до текущей схемы,
 * каждая запись — по схеме и принадлежит владельцу бэкапа.
 */
export function parseBackup(
  text: string,
  migrations: readonly Migration[] = MIGRATIONS,
  current: number = SCHEMA_VERSION,
): ParsedBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupError('Файл не читается: это не бэкап «Модульного английского».');
  }
  const env = envelopeSchema.safeParse(raw);
  if (!env.success) {
    throw new BackupError('Это не бэкап «Модульного английского» или файл повреждён.');
  }
  const f = env.data;
  if (f.formatVersion > BACKUP_FORMAT_VERSION || f.schemaVersion > current) {
    throw new BackupError(
      `Бэкап сделан более новой версией приложения (${f.appVersion}). Обновите приложение и повторите.`,
    );
  }
  const snapshot = migrateSnapshot(f.data, f.schemaVersion, current, migrations);
  validate(snapshot, f.userId);
  return {
    userId: f.userId,
    exportedAt: f.exportedAt,
    appVersion: f.appVersion,
    schemaVersion: f.schemaVersion,
    snapshot,
    counts: countSnapshot(snapshot),
  };
}

function validate(s: Snapshot, userId: string): void {
  for (const [store, rows] of Object.entries(s)) {
    const schema = RECORD_SCHEMAS[store as keyof typeof RECORD_SCHEMAS] as z.ZodType | undefined;
    if (!schema) throw new BackupError(`В бэкапе неизвестный раздел «${store}».`);
    rows.forEach((row, i) => {
      const r = schema.safeParse(row);
      if (!r.success) {
        throw new BackupError(`Повреждена запись ${i + 1} в разделе «${store}».`);
      }
      if ((r.data as { userId: unknown }).userId !== userId) {
        throw new BackupError(`Запись ${i + 1} в разделе «${store}» принадлежит другому профилю.`);
      }
    });
  }
}

/** Заменить данные пользователя содержимым бэкапа одной транзакцией. */
export async function restoreBackup(deps: CoreDeps, parsed: ParsedBackup): Promise<void> {
  await deps.storage.replaceAll(parsed.userId, parsed.snapshot);
}
