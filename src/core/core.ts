import { prefixRange } from '@ports/storage';
import type { Clock } from '@ports/clock';
import type { Random } from '@ports/random';
import type { Storage } from '@ports/storage';
import { monotonicUuidv7 } from '@shared/uuid';
import {
  exportBackup,
  parseBackup,
  restoreBackup,
  type Counts,
  type ParsedBackup,
} from './backup/backup';
import type { CoreDeps } from './context';
import { createJournal } from './journal/journal';
import { createKnowledge } from './knowledge/knowledge';
import { createLexicon } from './lexicon/lexicon';
import { DB_DEFINITION, IDX, STORES } from './storage/schema';
import { createSessions } from './sessions/sessions';
import { deviceSettings, userSettings } from './settings/settings';

/**
 * Сборка ядра (ADR-0002): сервисы приходят параметрами, поэтому в тестах
 * подставляются поддельные (ADR-0005). Данные — всегда в разрезе userId (ADR-0008).
 */

export interface CoreServices {
  storage: Storage;
  clock: Clock;
  random: Random;
}

export interface Persistence {
  /** Первый запуск на этом устройстве: тогда браузер просили не стирать данные (C-73). */
  firstRun: boolean;
  persisted: boolean;
}

function userCore(deps: CoreDeps, userId: string) {
  const sessions = createSessions(deps, userId);
  const env = { storage: deps.storage, now: () => deps.clock.now(), deviceId: () => deps.deviceId };
  return {
    userId,
    settings: userSettings(env, userId),
    sessions,
    journal: createJournal(deps, userId, sessions),
    knowledge: createKnowledge(deps, userId),
    lexicon: createLexicon(deps, userId),
    /** Сколько записей у пользователя — для экрана и проверки бэкапа. */
    async counts(): Promise<Counts> {
      const n = async (store: string, index: string | null) =>
        (await deps.storage.query(store, index, prefixRange(userId))).length;
      return {
        items: await n(STORES.items, IDX.itemsByUpdated),
        knowledge: await n(STORES.knowledge, null),
        attempts: await n(STORES.attempts, IDX.attemptsByAnswered),
        sessions: await n(STORES.sessions, IDX.sessionsByStarted),
        settings: (await deps.storage.exportAll(userId))[STORES.settings]?.length ?? 0,
      };
    },
  };
}

export type UserCore = ReturnType<typeof userCore>;

export async function openCore(services: CoreServices, opts: { appVersion: string }) {
  const { storage, clock, random } = services;
  await storage.open(DB_DEFINITION);

  const idRandom = random.fork('ids');
  const nextId = monotonicUuidv7(() => idRandom.next());
  const newId = () => nextId(clock.now());
  let deviceId = '';
  const device = deviceSettings({ storage, now: () => clock.now(), deviceId: () => deviceId });

  const known = await device.get<string>('deviceId');
  const firstRun = known === undefined;
  deviceId = known ?? newId();
  let persisted: boolean;
  if (firstRun) {
    await device.set('deviceId', deviceId);
    persisted = await storage.requestPersistence();
    await device.set('persistence', { requestedAt: clock.now(), granted: persisted });
  } else {
    persisted = await storage.isPersisted();
  }

  const deps: CoreDeps = { storage, clock, random, appVersion: opts.appVersion, deviceId, newId };
  const users = new Map<string, UserCore>();

  return {
    deviceId,
    appVersion: opts.appVersion,
    newId,
    deviceSettings: device,
    persistence: { firstRun, persisted } satisfies Persistence,

    forUser(userId: string): UserCore {
      let u = users.get(userId);
      if (!u) {
        u = userCore(deps, userId);
        users.set(userId, u);
      }
      return u;
    },

    backup: {
      export: (userId: string) => exportBackup(deps, userId),
      parse: (text: string) => parseBackup(text),
      /** Заменить данные и пересчитать знание из журнала (C-76). */
      async restore(parsed: ParsedBackup): Promise<void> {
        await restoreBackup(deps, parsed);
        users.delete(parsed.userId);
        await createKnowledge(deps, parsed.userId).rebuild();
      },
    },

    /** Стереть базу на устройстве целиком (страница тестовых данных). */
    destroyAll: () => storage.destroy(),
  };
}

export type Core = Awaited<ReturnType<typeof openCore>>;
