import { prefixRange, type Tx } from '@ports/storage';
import type { CoreDeps } from '../context';
import type { AttemptRecord, KnowledgeRecord } from '../storage/records';
import { IDX, STORES } from '../storage/schema';
import { emptyFsrs, review, type FsrsState } from './fsrs';

/**
 * Знание (ADR-0003): FSRS-состояние каждого itemRef. Это кэш — его можно
 * пересчитать из журнала (C-76). Меняет знание только ядро при записи попытки.
 */

/** Ссылка на контент пишется с префиксом модуля (`constructions:cx.want-to.base`), слово — UUID. */
export function itemSourceOf(itemRef: string): KnowledgeRecord['itemSource'] {
  return itemRef.includes(':') ? 'content' : 'lexicon';
}

function statusOf(f: FsrsState, prev: KnowledgeRecord['status'] | undefined) {
  if (prev === 'suspended') return 'suspended';
  if (f.state === 0) return 'new';
  return f.state === 2 ? 'review' : 'learning';
}

function fresh(userId: string, itemRef: string, at: number, deviceId: string): KnowledgeRecord {
  return {
    userId,
    itemRef,
    itemSource: itemSourceOf(itemRef),
    status: 'new',
    fsrs: emptyFsrs(at),
    lastAttemptId: null,
    createdAt: at,
    updatedAt: at,
    deviceId,
  };
}

/** Учесть одну попытку. Чистая функция: одна и та же для записи и для пересчёта. */
export function applyAttempt(
  prev: KnowledgeRecord | undefined,
  a: AttemptRecord,
  deviceId: string,
): KnowledgeRecord {
  const base = prev ?? fresh(a.userId, a.itemRef, a.answeredAt, deviceId);
  const fsrs = review(base.fsrs, a.rating, a.answeredAt);
  return {
    ...base,
    fsrs,
    status: statusOf(fsrs, base.status),
    lastAttemptId: a.id,
    updatedAt: a.answeredAt,
    deviceId,
  };
}

/** Внутри транзакции записи попытки: обновить знание по этой попытке. */
export async function updateKnowledgeInTx(
  tx: Tx,
  a: AttemptRecord,
  deviceId: string,
): Promise<KnowledgeRecord> {
  const prev = await tx.get<KnowledgeRecord>(STORES.knowledge, [a.userId, a.itemRef]);
  const next = applyAttempt(prev, a, deviceId);
  await tx.put(STORES.knowledge, next);
  return next;
}

export interface DueQuery {
  /** По умолчанию — сейчас. */
  now?: number;
  limit?: number;
}

export function createKnowledge(deps: CoreDeps, userId: string) {
  const { storage } = deps;

  return {
    get: (itemRef: string) => storage.get<KnowledgeRecord>(STORES.knowledge, [userId, itemRef]),

    /** Что повторять сейчас: срок наступил, не приостановлено; самые просроченные — первыми. */
    async due(q: DueQuery = {}): Promise<KnowledgeRecord[]> {
      const now = q.now ?? deps.clock.now();
      const rows = await storage.query<KnowledgeRecord>(STORES.knowledge, IDX.knowledgeByDue, {
        lower: [userId],
        upper: [userId, now],
      });
      const active = rows.filter((r) => r.status !== 'suspended');
      return q.limit === undefined ? active : active.slice(0, q.limit);
    },

    /** Начать учить новое: запись «новое, повторить сразу». Уже известное не трогает. */
    introduce: (itemRef: string) =>
      storage.transaction([STORES.knowledge], 'readwrite', async (tx) => {
        const prev = await tx.get<KnowledgeRecord>(STORES.knowledge, [userId, itemRef]);
        if (prev) return prev;
        const rec = fresh(userId, itemRef, deps.clock.now(), deps.deviceId);
        await tx.put(STORES.knowledge, rec);
        return rec;
      }),

    /**
     * Пересчитать знание из журнала (C-76): нужно после восстановления бэкапа,
     * а потом — после слияния журналов с разных устройств. Записи без попыток
     * (только «начать учить») и приостановка сохраняются.
     */
    rebuild: () =>
      storage.transaction([STORES.knowledge, STORES.attempts], 'readwrite', async (tx) => {
        const attempts = await tx.query<AttemptRecord>(
          STORES.attempts,
          IDX.attemptsByAnswered,
          prefixRange(userId),
        );
        const existing = await tx.query<KnowledgeRecord>(
          STORES.knowledge,
          null,
          prefixRange(userId),
        );
        const byRef = new Map(existing.map((k) => [k.itemRef, k]));
        const rebuilt = new Map<string, KnowledgeRecord>();
        for (const a of attempts) {
          const old = byRef.get(a.itemRef);
          const start =
            rebuilt.get(a.itemRef) ??
            (old
              ? {
                  ...fresh(userId, a.itemRef, old.createdAt, deps.deviceId),
                  status: old.status === 'suspended' ? ('suspended' as const) : ('new' as const),
                }
              : undefined);
          rebuilt.set(a.itemRef, applyAttempt(start, a, deps.deviceId));
        }
        for (const rec of rebuilt.values()) await tx.put(STORES.knowledge, rec);
        return rebuilt.size;
      }),
  };
}

export type KnowledgeApi = ReturnType<typeof createKnowledge>;
