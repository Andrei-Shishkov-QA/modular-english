/** Чистые текстовые утилиты без зависимостей. */

/** Схлопнуть пробелы и обрезать края: «  I  want » → «I want». */
export function squashSpaces(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}
