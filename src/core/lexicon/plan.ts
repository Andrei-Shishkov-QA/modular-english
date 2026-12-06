import type { ItemRecord } from '../storage/records';
import type { DuocardsRow, RowError } from './duocards';
import { enKey, isSentence, splitSenses } from './normalize';
import { slotTagsFor, suggestPos } from './pos';

/**
 * План импорта без дублей (C-62) — чистая функция: что добавить, что дополнить,
 * что пропустить. Запись в базу — отдельно, одной транзакцией.
 */

export interface ImportReport {
  total: number;
  added: number;
  /** Слово уже было — добавлены новые значения. */
  merged: number;
  /** Слово и все его значения уже были. */
  skipped: number;
  /** Сколько пар синонимов связано. */
  synonymLinks: number;
  /** Сколько новых слов просят проверить часть речи. */
  needsReview: number;
  errors: RowError[];
}

export interface PlanContext {
  userId: string;
  deviceId: string;
  importId: string;
  now: number;
  newId(): string;
}

function newItem(row: DuocardsRow, key: string, ctx: PlanContext): ItemRecord {
  const sentence = isSentence(row.front);
  const senses = splitSenses(row.back, sentence);
  const guess = suggestPos(row.front, senses, sentence);
  return {
    id: ctx.newId(),
    userId: ctx.userId,
    createdAt: ctx.now,
    updatedAt: ctx.now,
    deletedAt: null,
    deviceId: ctx.deviceId,
    kind: key.includes(' ') ? 'phrase' : 'word',
    en: row.front,
    enKey: key,
    senses,
    ruKeys: senses.map((s) => s.ruKey),
    pos: guess.pos,
    // Угаданная часть речи действует сразу (C-82); «unknown» — угадано, но спорно.
    // Исправить можно в «Мои слова» или кнопкой «Не подходит» в упражнении.
    posStatus: sentence ? 'confirmed' : guess.doubtful ? 'unknown' : 'suggested',
    slotTags: slotTagsFor(guess.pos),
    synonymIds: [],
    learned: true, // C-61: всё импортированное считается выученным
    origin: {
      type: 'duocards',
      importId: ctx.importId,
      ...(row.publishedAt ? { publishedAt: row.publishedAt } : {}),
      ...(row.hint ? { hint: row.hint } : {}),
    },
  };
}

/** Связать синонимы: разные слова с общим значением (issue / defect = «проблема»). */
function linkSynonyms(items: Map<string, ItemRecord>, changed: Set<string>, now: number): number {
  const byRu = new Map<string, string[]>();
  for (const it of items.values()) {
    for (const k of it.ruKeys) byRu.set(k, [...(byRu.get(k) ?? []), it.id]);
  }
  const byId = new Map([...items.values()].map((i) => [i.id, i]));
  let links = 0;
  for (const ids of byRu.values()) {
    for (const a of ids) {
      for (const b of ids) {
        const item = byId.get(a) as ItemRecord;
        if (a === b || item.synonymIds.includes(b)) continue;
        item.synonymIds = [...item.synonymIds, b].sort();
        item.updatedAt = now;
        changed.add(item.enKey);
        if (a < b) links++;
      }
    }
  }
  return links;
}

export function planImport(
  existing: readonly ItemRecord[],
  rows: readonly DuocardsRow[],
  errors: readonly RowError[],
  ctx: PlanContext,
): { write: ItemRecord[]; report: ImportReport } {
  const items = new Map<string, ItemRecord>();
  for (const it of existing) if (it.deletedAt === null) items.set(it.enKey, structuredClone(it));
  const changed = new Set<string>();
  const report: ImportReport = {
    total: rows.length + errors.length,
    added: 0,
    merged: 0,
    skipped: 0,
    synonymLinks: 0,
    needsReview: 0,
    errors: [...errors],
  };

  for (const row of rows) {
    const key = enKey(row.front);
    if (!key) {
      report.errors.push({ record: row.record, reason: `пустое слово «${row.front}»` });
      continue;
    }
    const known = items.get(key);
    if (!known) {
      const item = newItem(row, key, ctx);
      if (item.senses.length === 0) {
        report.errors.push({ record: row.record, reason: `нет перевода у «${row.front}»` });
        continue;
      }
      items.set(key, item);
      changed.add(key);
      report.added++;
      continue;
    }
    const fresh = splitSenses(row.back, isSentence(row.front)).filter(
      (s) => !known.ruKeys.includes(s.ruKey),
    );
    if (fresh.length === 0) {
      report.skipped++;
      continue;
    }
    known.senses = [...known.senses, ...fresh];
    known.ruKeys = known.senses.map((s) => s.ruKey);
    known.updatedAt = ctx.now;
    changed.add(key);
    report.merged++;
  }

  report.synonymLinks = linkSynonyms(items, changed, ctx.now);
  const write = [...changed].map((k) => items.get(k) as ItemRecord);
  report.needsReview = write.filter((i) => i.posStatus === 'unknown').length;
  return { write, report };
}
