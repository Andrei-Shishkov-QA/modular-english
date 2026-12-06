import { ImportFormatError } from '@core/lexicon/duocards';
import type { ImportReport } from '@core/lexicon/plan';
import type { App } from './boot';

/** Сценарий кнопки «Импорт из Duocards» — без разметки, чтобы проверять тестом. */
export type ImportOutcome =
  | { kind: 'none' }
  | { kind: 'error'; message: string }
  | { kind: 'done'; fileName: string; report: ImportReport };

export async function importFromFile(app: App): Promise<ImportOutcome> {
  const file = await app.platform.files.pickText([
    '.csv',
    'text/csv',
    'text/comma-separated-values',
  ]);
  if (!file) return { kind: 'none' };
  try {
    const report = await app.core.forUser(app.user.value.id).lexicon.importDuocards(file.text);
    app.dataVersion.value++;
    return { kind: 'done', fileName: file.name, report };
  } catch (e) {
    const message = e instanceof ImportFormatError ? e.message : 'Не удалось импортировать файл.';
    return { kind: 'error', message };
  }
}

/** Отчёт импорта одной строкой (C-62). */
export function describeReport(r: ImportReport): string {
  const parts = [
    `Добавлено ${r.added}`,
    `дополнено новыми значениями ${r.merged}`,
    `уже было ${r.skipped}`,
  ];
  if (r.synonymLinks > 0) parts.push(`связано синонимов ${r.synonymLinks}`);
  if (r.errors.length > 0) parts.push(`не прочитано ${r.errors.length}`);
  return `Записей в файле: ${r.total}. ${parts.join(', ')}.`;
}
