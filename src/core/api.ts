/**
 * Единственный публичный вход в ядро для модулей (ADR-0002, ADR-0004).
 * Модули импортируют отсюда только типы; живые объекты приходят в контексте.
 * Поля меняются только добавлением.
 */

export interface ModuleManifest {
  id: string;
  version: string;
  title: string;
}

export type { AttemptInput, AttemptResult } from './journal/journal';
export type {
  AttemptRecord as Attempt,
  KnowledgeRecord as Knowledge,
  SessionRecord as Session,
} from './storage/records';
export type { DueQuery } from './knowledge/knowledge';
export type { LexiconQuery } from './lexicon/lexicon';
export type { ItemRecord as LexiconEntry } from './storage/records';

/** Версия контракта ядра для модулей. */
export type CoreApiVersion = 1;
