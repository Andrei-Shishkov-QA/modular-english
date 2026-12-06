import { BackupError, type ParsedBackup } from '@core/backup/backup';
import type { App } from './boot';

/**
 * Сценарии кнопок «Скачать бэкап» и «Загрузить бэкап» — без разметки,
 * чтобы проверять их тестами на поддельных сервисах.
 */

const MIME = 'application/json';

export async function downloadBackup(app: App): Promise<string> {
  const { fileName, text, counts } = await app.core.backup.export(app.user.value.id);
  const how = await app.platform.files.saveText(fileName, text, MIME);
  if (how === 'cancelled') return 'Сохранение отменено.';
  const what = `попыток ${counts.attempts}, сессий ${counts.sessions}, слов ${counts.items}`;
  return how === 'shared'
    ? `Бэкап готов (${what}). Выберите «Сохранить в Файлы».`
    : `Бэкап скачан: ${fileName} (${what}).`;
}

export type PickOutcome =
  | { kind: 'none' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; parsed: ParsedBackup; fileName: string; currentHasData: boolean };

export async function pickBackup(app: App): Promise<PickOutcome> {
  const file = await app.platform.files.pickText(['.json', MIME]);
  if (!file) return { kind: 'none' };
  try {
    const parsed = app.core.backup.parse(file.text);
    const c = await app.core.forUser(app.user.value.id).counts();
    const currentHasData = c.attempts + c.sessions + c.items > 0;
    return { kind: 'ready', parsed, fileName: file.name, currentHasData };
  } catch (e) {
    const message = e instanceof BackupError ? e.message : 'Не удалось прочитать файл бэкапа.';
    return { kind: 'error', message };
  }
}

/**
 * Восстановить: данные пишутся с тем же userId, что в файле (ADR-0008),
 * поэтому профиль из бэкапа становится текущим на этом устройстве.
 */
export async function applyBackup(app: App, parsed: ParsedBackup): Promise<string> {
  await app.core.backup.restore(parsed);
  const known = (await app.auth.listProfiles()).find((p) => p.id === parsed.userId);
  await app.auth.adoptProfile(known ?? { id: parsed.userId, displayName: 'Я', kind: 'local' });
  await app.auth.switchProfile(parsed.userId);
  app.user.value = app.auth.currentUser();
  app.dataVersion.value++;
  const c = parsed.counts;
  return `Бэкап восстановлен: попыток ${c.attempts}, сессий ${c.sessions}, слов ${c.items}.`;
}
