/** Порт файлов (ADR-0005): нужен для бэкапа — сохранить и выбрать файл. */

/**
 * Как файл ушёл к пользователю:
 * - `downloaded` — обычное скачивание (ноутбук);
 * - `shared` — системное меню «Поделиться» → «Сохранить в Файлы» (iPhone);
 * - `cancelled` — пользователь закрыл меню, ничего не сохранено.
 */
export type SaveResult = 'downloaded' | 'shared' | 'cancelled';

export interface PickedFile {
  name: string;
  text: string;
}

export interface Files {
  saveText(name: string, text: string, mime: string): Promise<SaveResult>;
  /** `null` — пользователь ничего не выбрал. `accept` — например ['.json', 'application/json']. */
  pickText(accept: string[]): Promise<PickedFile | null>;
}
