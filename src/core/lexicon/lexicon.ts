import { prefixRange } from '@ports/storage';
import type { CoreDeps } from '../context';
import type { ItemRecord } from '../storage/records';
import { IDX, STORES } from '../storage/schema';
import { parseDuocards } from './duocards';
import { planImport, type ImportReport } from './plan';
import { slotTagsFor, type Pos } from './pos';

/**
 * Словарь пользователя (ADR-0003, ADR-0011): импорт Duocards без дублей,
 * исправление части речи, поиск слов для слотов (для модулей, ADR-0004).
 */

export interface LexiconQuery {
  /** Тип слота из контента: noun_phrase, verb_phrase… */
  slotTag: string;
  limit?: number;
}

export function createLexicon(deps: CoreDeps, userId: string) {
  const { storage } = deps;

  const all = async (): Promise<ItemRecord[]> =>
    (await storage.query<ItemRecord>(STORES.items, IDX.itemsByUpdated, prefixRange(userId))).filter(
      (i) => i.deletedAt === null,
    );

  async function update(ids: readonly string[], change: (i: ItemRecord) => ItemRecord) {
    return storage.transaction([STORES.items], 'readwrite', async (tx) => {
      let n = 0;
      for (const id of ids) {
        const item = await tx.get<ItemRecord>(STORES.items, id);
        if (!item || item.userId !== userId) continue;
        await tx.put(STORES.items, change(item));
        n++;
      }
      return n;
    });
  }

  const confirm = (i: ItemRecord, pos: Pos): ItemRecord => ({
    ...i,
    pos,
    posStatus: 'confirmed',
    slotTags: slotTagsFor(pos),
    updatedAt: deps.clock.now(),
    deviceId: deps.deviceId,
  });

  return {
    /** Все слова пользователя по алфавиту. */
    async list(): Promise<ItemRecord[]> {
      return (await all()).sort((a, b) => a.enKey.localeCompare(b.enKey, 'en'));
    },

    /**
     * Импорт CSV из Duocards одной транзакцией. Повторный импорт того же файла
     * ничего не меняет (C-62).
     */
    async importDuocards(text: string): Promise<ImportReport> {
      const { rows, errors } = parseDuocards(text);
      const importId = deps.newId();
      return storage.transaction([STORES.items], 'readwrite', async (tx) => {
        const existing = (
          await tx.query<ItemRecord>(STORES.items, IDX.itemsByUpdated, prefixRange(userId))
        ).filter((i) => i.deletedAt === null);
        const { write, report } = planImport(existing, rows, errors, {
          userId,
          deviceId: deps.deviceId,
          importId,
          now: deps.clock.now(),
          newId: deps.newId,
        });
        for (const item of write) await tx.put(STORES.items, item);
        return report;
      });
    },

    /** Выбрать часть речи вручную (C-57, C-82). */
    setPos: (id: string, pos: Pos) => update([id], (i) => confirm(i, pos)),

    /**
     * Слова для слота (ADR-0004: ctx.core.lexicon.find): выученные, с подходящей частью речи —
     * угаданной или выбранной (C-82).
     */
    async find(q: LexiconQuery): Promise<ItemRecord[]> {
      const found = (await all()).filter((i) => i.learned && i.slotTags.includes(q.slotTag));
      return q.limit === undefined ? found : found.slice(0, q.limit);
    },
  };
}

export type LexiconApi = ReturnType<typeof createLexicon>;
