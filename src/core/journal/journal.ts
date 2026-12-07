import { only, prefixRange } from '@ports/storage';
import type { CoreDeps } from '../context';
import { updateKnowledgeInTx } from '../knowledge/knowledge';
import { attemptSchema, type AttemptRecord, type KnowledgeRecord } from '../storage/records';
import { IDX, STORES } from '../storage/schema';
import type { SessionsApi } from '../sessions/sessions';
import { rateAttempt } from './rating';

/**
 * Журнал попыток (правило 4, ADR-0003, ADR-0004): единственный способ записать
 * результат. Записи только добавляются — ни изменить, ни удалить их нельзя.
 */

/** Что передаёт модуль. Остальное (id, userId, sessionId, оценку, версии, время ответа) ставит ядро. */
export type AttemptInput = Omit<
  AttemptRecord,
  | 'id'
  | 'userId'
  | 'deviceId'
  | 'sessionId'
  | 'rating'
  | 'answeredAt'
  | 'appVersion'
  | 'contentVersion'
> & { contentVersion?: string };

export interface AttemptResult {
  attempt: AttemptRecord;
  /** Новое состояние знания: когда повторить. */
  knowledge: KnowledgeRecord;
}

export function createJournal(deps: CoreDeps, userId: string, sessions: SessionsApi) {
  const { storage } = deps;

  return {
    async record(input: AttemptInput): Promise<AttemptResult> {
      const session = sessions.current();
      if (!session) throw new Error('Нет активной сессии: попытка пишется только внутри занятия');
      if (!Number.isFinite(input.responseMs) || input.responseMs < 0) {
        throw new Error('Время до ответа обязательно (ограничитель 10)');
      }
      const { contentVersion, ...rest } = input;
      const attempt = attemptSchema.parse({
        ...rest,
        id: deps.newId(),
        userId,
        deviceId: deps.deviceId,
        sessionId: session.id,
        rating: rateAttempt(input.result, input.responseMs),
        answeredAt: deps.clock.now(),
        appVersion: deps.appVersion,
        contentVersion: contentVersion ?? '',
      });
      return storage.transaction([STORES.attempts, STORES.knowledge], 'readwrite', async (tx) => {
        await tx.put(STORES.attempts, attempt);
        const knowledge = await updateKnowledgeInTx(tx, attempt, deps.deviceId);
        return { attempt, knowledge };
      });
    },

    /** Была ли уже такая фраза (C-41, C-47). */
    async seen(promptKey: string): Promise<boolean> {
      const rows = await storage.query(
        STORES.attempts,
        IDX.attemptsByPrompt,
        only([userId, promptKey]),
        {
          limit: 1,
        },
      );
      return rows.length > 0;
    },

    /** Последние попытки — новые первыми. */
    list: (opts: { limit?: number } = {}) =>
      storage.query<AttemptRecord>(STORES.attempts, IDX.attemptsByAnswered, prefixRange(userId), {
        reverse: true,
        ...opts,
      }),

    /** Вся история по времени, старые первыми; фильтр по модулю и началу itemRef (ADR-0014). */
    async history(q: { moduleId?: string; itemPrefix?: string } = {}): Promise<AttemptRecord[]> {
      const rows = await storage.query<AttemptRecord>(
        STORES.attempts,
        IDX.attemptsByAnswered,
        prefixRange(userId),
      );
      return rows.filter(
        (r) =>
          (q.moduleId === undefined || r.moduleId === q.moduleId) &&
          (q.itemPrefix === undefined || r.itemRef.startsWith(q.itemPrefix)),
      );
    },

    async bySession(sessionId: string): Promise<AttemptRecord[]> {
      const rows = await storage.query<AttemptRecord>(
        STORES.attempts,
        IDX.attemptsBySession,
        only(sessionId),
      );
      return rows.filter((r) => r.userId === userId);
    },
  };
}

export type JournalApi = ReturnType<typeof createJournal>;
