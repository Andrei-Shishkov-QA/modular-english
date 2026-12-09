/**
 * Единственный публичный вход в ядро для модулей (ADR-0002, ADR-0004).
 * Модули импортируют отсюда только типы; живые объекты приходят в контексте.
 * Поля меняются только добавлением.
 */
import type { Clock } from '@ports/clock';
import type { Random } from '@ports/random';
import type { Asr } from '@ports/asr';
import type { Speech } from '@ports/speech';
import type { AttemptInput, AttemptResult } from './journal/journal';
import type { DueQuery } from './knowledge/knowledge';
import type { LexiconQuery } from './lexicon/lexicon';
import type { Pos } from './lexicon/pos';
import type { AttemptRecord, ItemRecord, KnowledgeRecord, SessionRecord } from './storage/records';

export type { AttemptInput, AttemptResult } from './journal/journal';
export type {
  AttemptRecord as Attempt,
  KnowledgeRecord as Knowledge,
  SessionRecord as Session,
} from './storage/records';
export type { DueQuery } from './knowledge/knowledge';
export type { LexiconQuery } from './lexicon/lexicon';
export type { ItemRecord as LexiconEntry } from './storage/records';
export type { Pos } from './lexicon/pos';

/** Версия контракта ядра для модулей. */
export type CoreApiVersion = 1;

export type ServiceName = 'storage' | 'clock' | 'random' | 'speech' | 'recognition';

export interface MechanicInfo {
  id: string;
  title: string;
  /** Уровни сложности 1–3 (C-12), на которых механика используется. */
  levels: readonly (1 | 2 | 3)[];
}

/** Манифест модуля (ADR-0004): маленький, загружается сразу; сам модуль — лениво. */
export interface ModuleManifest {
  id: string;
  version: string;
  title: string;
  surfaces?: readonly 'screen'[];
  levels?: readonly (1 | 2 | 3)[];
  mechanics?: readonly MechanicInfo[];
  services?: { required: readonly ServiceName[]; optional: readonly ServiceName[] };
  /** Какой пакет контента нужен (ADR-0006): папка content/<pack>/. */
  content?: { pack: string };
  load?: () => Promise<LearningModule>;
}

/** Файл пакета контента: путь внутри пакета и разобранный JSON. */
export interface ContentFile {
  path: string;
  data: unknown;
}

/** Пакет контента после проверки схемой модуля (ADR-0006). */
export interface ContentPack<T> {
  pack: string;
  version: string;
  data: T;
}

/** Схема пакета: модуль превращает файлы пакета в свои данные или возвращает ошибки. */
export interface ContentSchema<T> {
  parse(files: readonly ContentFile[]): { ok: true; data: T } | { ok: false; errors: string[] };
}

export interface MountParams {
  /** Что показать: экран модуля по умолчанию или, например, занятие. */
  view?: string;
  /** Параметры экрана (режим занятия и т. п.). */
  [key: string]: unknown;
}

export type Unmount = () => void;

export interface LearningModule {
  contentSchema?: ContentSchema<unknown>;
  init(ctx: ModuleContext): Promise<void>;
  mount(target: HTMLElement, ctx: ModuleContext, params: MountParams): Unmount;
}

export interface JournalQuery {
  /** Только попытки этого модуля. */
  moduleId?: string;
  /** itemRef начинается с… (например, `constructions:cx.want-to`). */
  itemPrefix?: string;
}

export interface SessionsCtx {
  current(): SessionRecord | null;
  start(opts?: { mode?: SessionRecord['mode']; onTimeUp?: () => void }): Promise<SessionRecord>;
  extend(): Promise<SessionRecord>;
  finish(): Promise<SessionRecord | null>;
  timeLeftMs(): number;
  /** Случайность с зерном текущего занятия (C-72): одно зерно — то же занятие. */
  random(label: string): Random;
}

export interface Logger {
  warn(message: string, extra?: unknown): void;
  error(message: string, extra?: unknown): void;
}

/** Всё, что модуль получает от ядра (ADR-0004). Меняется только добавлением. */
export interface ModuleContext {
  userId: string;
  moduleId: string;
  core: {
    lexicon: {
      find(q: LexiconQuery): Promise<ItemRecord[]>;
      /** Исправить часть речи («Не подходит», C-82); 'other' — не подставлять в слоты. */
      setPos(id: string, pos: Pos): Promise<number>;
    };
    content: { get<T>(pack: string): ContentPack<T> };
    scheduler: {
      due(q?: DueQuery): Promise<KnowledgeRecord[]>;
      introduce(itemRef: string): Promise<KnowledgeRecord>;
    };
    journal: {
      record(a: AttemptInput): Promise<AttemptResult>;
      seen(promptKey: string): Promise<boolean>;
      /** История попыток по времени (старые первыми) — этапы считаются из неё (ADR-0014). */
      history(q?: JournalQuery): Promise<AttemptRecord[]>;
    };
    sessions: SessionsCtx;
    settings: {
      get<T>(key: string): Promise<T | undefined>;
      set<T>(key: string, v: T): Promise<void>;
    };
  };
  services: {
    clock: Clock;
    random: Random;
    /** Голос уже выбран ядром (ADR-0009); может не быть — упрощённый режим (правило 6). */
    speech?: Speech;
    /** Распознавание речи (ADR-0020); может не быть или быть выключено — тогда самопроверка. */
    recognition?: Asr;
  };
  log: Logger;
  /** Есть ли сеть сейчас — только чтобы спрятать онлайн-кнопки (YouGlish, C-67). */
  online(): boolean;
}
