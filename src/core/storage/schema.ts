import type { DbDefinition, Migration } from '@ports/storage';
import {
  attemptSchema,
  itemSchema,
  knowledgeSchema,
  sessionSchema,
  settingSchema,
} from './records';

/**
 * Схема базы (ADR-0003). Версия схемы = номер версии IndexedDB.
 * Правила: старую миграцию после выпуска не редактируют, только добавляют новую;
 * у каждой миграции есть тест (migrations.test.ts).
 */

export const DB_NAME = 'modular-english';

export const STORES = {
  items: 'items',
  knowledge: 'knowledge',
  attempts: 'attempts',
  sessions: 'sessions',
  settings: 'settings',
} as const;

export const IDX = {
  itemsByEnKey: 'by_user_enKey',
  itemsByUpdated: 'by_user_updated',
  itemsByRuKey: 'by_ruKey',
  knowledgeByDue: 'by_user_due',
  knowledgeByStatus: 'by_user_status',
  attemptsByAnswered: 'by_user_answered',
  attemptsByItem: 'by_user_item',
  attemptsByPrompt: 'by_user_prompt',
  attemptsBySession: 'by_session',
  sessionsByStarted: 'by_user_started',
} as const;

const v1: Migration = {
  version: 1,
  description: 'Начальная схема: 5 хранилищ (контент — файлы приложения, C-74)',
  structure(s) {
    s.createStore({
      name: STORES.items,
      keyPath: 'id',
      indexes: [
        { name: IDX.itemsByEnKey, keyPath: ['userId', 'enKey'], unique: true },
        { name: IDX.itemsByUpdated, keyPath: ['userId', 'updatedAt'] },
        { name: IDX.itemsByRuKey, keyPath: 'ruKeys', multiEntry: true },
      ],
    });
    s.createStore({
      name: STORES.knowledge,
      keyPath: ['userId', 'itemRef'],
      indexes: [
        { name: IDX.knowledgeByDue, keyPath: ['userId', 'fsrs.due'] },
        { name: IDX.knowledgeByStatus, keyPath: ['userId', 'status'] },
      ],
    });
    s.createStore({
      name: STORES.attempts,
      keyPath: 'id',
      indexes: [
        { name: IDX.attemptsByAnswered, keyPath: ['userId', 'answeredAt'] },
        { name: IDX.attemptsByItem, keyPath: ['userId', 'itemRef'] },
        { name: IDX.attemptsByPrompt, keyPath: ['userId', 'promptKey'] },
        { name: IDX.attemptsBySession, keyPath: 'sessionId' },
      ],
    });
    s.createStore({
      name: STORES.sessions,
      keyPath: 'id',
      indexes: [{ name: IDX.sessionsByStarted, keyPath: ['userId', 'startedAt'] }],
    });
    s.createStore({ name: STORES.settings, keyPath: 'id', indexes: [] });
  },
};

/**
 * v2 (C-82, ADR-0013): угаданная часть речи действует сразу — слова, импортированные в v0.0.4
 * без подтверждения, получают слоты по своей части речи. Таблица записана здесь, а не взята
 * из lexicon/pos.ts: выпущенная миграция не должна меняться вместе с кодом.
 */
const V2_SLOTS: Record<string, string[]> = { noun: ['noun_phrase'], verb: ['verb_phrase'] };
const v2: Migration = {
  version: 2,
  description: 'Словарь: слоты по угаданной части речи без подтверждения',
  data: {
    [STORES.items]: (r) => {
      const item = r as { pos: string | null; slotTags: string[] };
      if (item.slotTags.length > 0 || !item.pos) return item;
      return { ...item, slotTags: V2_SLOTS[item.pos] ?? [] };
    },
  },
};

/**
 * v3 (ADR-0014 §5, ADR-0015): у занятия появился режим «только повторение» (`mode: 'review'`).
 * Старые записи остаются верными как есть; версия растёт, чтобы бэкап нового приложения
 * не открывался в старом (оно не знает этот режим).
 */
const v3: Migration = {
  version: 3,
  description: 'Сессии: режим «только повторение» (review)',
  data: { [STORES.sessions]: (r) => r },
};

/** Все миграции по порядку. Новая версия схемы = новая запись в конце. */
export const MIGRATIONS: readonly Migration[] = [v1, v2, v3];

export const SCHEMA_VERSION = MIGRATIONS.length;

export const DB_DEFINITION: DbDefinition = {
  name: DB_NAME,
  version: SCHEMA_VERSION,
  migrations: MIGRATIONS,
};

/** Проверка записей текущей версии — для восстановления бэкапа. */
export const RECORD_SCHEMAS = {
  [STORES.items]: itemSchema,
  [STORES.knowledge]: knowledgeSchema,
  [STORES.attempts]: attemptSchema,
  [STORES.sessions]: sessionSchema,
  [STORES.settings]: settingSchema,
} as const;
