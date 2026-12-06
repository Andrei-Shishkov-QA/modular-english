import type { Files, PickedFile } from '@ports/files';

/** Файлы для тестов: «сохранённое» копится в `saved`, «выбор» берётся из очереди `toPick`. */
export interface FakeFiles extends Files {
  readonly saved: { name: string; text: string; mime: string }[];
  readonly toPick: (PickedFile | null)[];
}

export function createFakeFiles(): FakeFiles {
  const saved: FakeFiles['saved'] = [];
  const toPick: FakeFiles['toPick'] = [];
  return {
    saved,
    toPick,
    async saveText(name, text, mime) {
      saved.push({ name, text, mime });
      return 'downloaded';
    },
    async pickText() {
      return toPick.shift() ?? null;
    },
  };
}
