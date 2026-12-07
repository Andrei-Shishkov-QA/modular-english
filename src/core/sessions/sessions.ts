import { prefixRange } from '@ports/storage';
import type { CoreDeps } from '../context';
import type { SessionRecord } from '../storage/records';
import { IDX, STORES } from '../storage/schema';

/**
 * Сессии (ADR-0003, ADR-0004): занятие открывает и закрывает ядро.
 * 10 минут (короткий режим — 5), кнопка «ещё 3 минуты» (C-48), зерно случайности (C-72).
 */
export const PLANNED_MS = { normal: 10 * 60_000, short: 5 * 60_000, review: 10 * 60_000 } as const;
export const EXTEND_MS = 3 * 60_000;

export interface StartOptions {
  mode?: SessionRecord['mode'];
  /** Ядро сообщает модулю «время вышло» (по Clock). */
  onTimeUp?: () => void;
}

export function createSessions(deps: CoreDeps, userId: string) {
  const { storage, clock } = deps;
  let current: SessionRecord | null = null;
  let startMono = 0;
  let cancelTimer: () => void = () => {};
  let onTimeUp: (() => void) | undefined;

  const save = (s: SessionRecord) =>
    storage.transaction([STORES.sessions], 'readwrite', (tx) => tx.put(STORES.sessions, s));

  const elapsedMs = () => clock.monotonic() - startMono;
  const timeLeftMs = () =>
    current ? Math.max(0, current.plannedMs + current.extendedMs - elapsedMs()) : 0;

  function schedule() {
    cancelTimer();
    const cb = onTimeUp;
    cancelTimer = cb ? clock.after(timeLeftMs(), cb) : () => {};
  }

  async function close(status: 'finished' | 'abandoned'): Promise<SessionRecord | null> {
    if (!current) return null;
    cancelTimer();
    const now = clock.now();
    const done: SessionRecord = { ...current, status, endedAt: now, updatedAt: now };
    current = null;
    await save(done);
    return done;
  }

  return {
    current: () => current,
    timeLeftMs,

    async start(moduleId: string, opts: StartOptions = {}): Promise<SessionRecord> {
      await close('abandoned');
      const mode = opts.mode ?? 'normal';
      const now = clock.now();
      const s: SessionRecord = {
        id: deps.newId(),
        userId,
        createdAt: now,
        updatedAt: now,
        deviceId: deps.deviceId,
        moduleId,
        startedAt: now,
        endedAt: null,
        plannedMs: PLANNED_MS[mode],
        extendedMs: 0,
        mode,
        seed: deps.random.int(0, 0xffffffff),
        status: 'active',
        appVersion: deps.appVersion,
      };
      await save(s);
      current = s;
      startMono = clock.monotonic();
      onTimeUp = opts.onTimeUp;
      schedule();
      return s;
    },

    async extend(ms = EXTEND_MS): Promise<SessionRecord> {
      if (!current) throw new Error('Нет активной сессии');
      current = { ...current, extendedMs: current.extendedMs + ms, updatedAt: clock.now() };
      await save(current);
      schedule();
      return current;
    },

    finish: () => close('finished'),
    abandon: () => close('abandoned'),

    /** Сессии, оставшиеся «активными» после закрытия приложения, помечаются брошенными. */
    async abandonStale(): Promise<number> {
      return storage.transaction([STORES.sessions], 'readwrite', async (tx) => {
        const rows = await tx.query<SessionRecord>(
          STORES.sessions,
          IDX.sessionsByStarted,
          prefixRange(userId),
        );
        const stale = rows.filter((r) => r.status === 'active' && r.id !== current?.id);
        for (const r of stale) {
          const at = clock.now();
          await tx.put(STORES.sessions, { ...r, status: 'abandoned', endedAt: at, updatedAt: at });
        }
        return stale.length;
      });
    },

    list: (opts: { limit?: number } = {}) =>
      storage.query<SessionRecord>(STORES.sessions, IDX.sessionsByStarted, prefixRange(userId), {
        reverse: true,
        ...opts,
      }),
  };
}

export type SessionsApi = ReturnType<typeof createSessions>;
