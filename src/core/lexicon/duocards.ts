import { parseCsv } from './csv';

/** Экспорт Duocards: front, back, hint, publishedAt (C-57). */
export interface DuocardsRow {
  /** Номер записи в файле (заголовок — 1). */
  record: number;
  front: string;
  back: string;
  hint: string;
  publishedAt: string;
}

export interface RowError {
  record: number;
  reason: string;
}

export class ImportFormatError extends Error {
  override name = 'ImportFormatError';
}

export function parseDuocards(text: string): { rows: DuocardsRow[]; errors: RowError[] } {
  const table = parseCsv(text);
  const header = (table[0] ?? []).map((h) => h.trim().toLowerCase());
  const col = (name: string) => header.indexOf(name);
  if (col('front') < 0 || col('back') < 0) {
    throw new ImportFormatError(
      'Это не экспорт Duocards: в первой строке нужны столбцы front и back.',
    );
  }
  const rows: DuocardsRow[] = [];
  const errors: RowError[] = [];
  table.slice(1).forEach((cells, i) => {
    const get = (name: string) => (col(name) < 0 ? '' : (cells[col(name)] ?? '').trim());
    const record = i + 2;
    const row = {
      record,
      front: get('front'),
      back: get('back'),
      hint: get('hint'),
      publishedAt: get('publishedat'),
    };
    if (!row.front) errors.push({ record, reason: 'нет английской стороны' });
    else if (!row.back) errors.push({ record, reason: `нет перевода у «${row.front}»` });
    else rows.push(row);
  });
  return { rows, errors };
}
