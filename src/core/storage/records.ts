import { z } from 'zod';

/**
 * Записи схемы v1 (ADR-0003, уточнения — ADR-0010). Схемы Zod — одновременно
 * типы TypeScript и проверка бэкап-файла при восстановлении.
 */

const ms = z.number().finite();
const common = {
  id: z.string().min(1),
  userId: z.string().min(1),
  createdAt: ms,
  updatedAt: ms,
  deviceId: z.string(),
};

export const itemSchema = z.object({
  ...common,
  deletedAt: ms.nullable(),
  kind: z.enum(['word', 'phrase']),
  en: z.string(),
  enKey: z.string(),
  senses: z.array(z.object({ ru: z.string(), ruKey: z.string(), note: z.string().optional() })),
  ruKeys: z.array(z.string()),
  pos: z.enum(['noun', 'verb', 'adj', 'adv', 'other']).nullable(),
  posStatus: z.enum(['unknown', 'suggested', 'confirmed']),
  slotTags: z.array(z.string()),
  synonymIds: z.array(z.string()),
  learned: z.boolean(),
  origin: z.union([
    z.object({
      type: z.literal('duocards'),
      importId: z.string(),
      publishedAt: z.string().optional(),
      hint: z.string().optional(),
    }),
    z.object({ type: z.literal('manual') }),
  ]),
});

export const fsrsSchema = z.object({
  due: ms,
  stability: ms,
  difficulty: ms,
  scheduledDays: ms,
  learningSteps: ms,
  reps: z.number().int(),
  lapses: z.number().int(),
  state: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  lastReviewAt: ms.nullable(),
});

export const knowledgeSchema = z.object({
  userId: z.string().min(1),
  itemRef: z.string().min(1),
  itemSource: z.enum(['lexicon', 'content']),
  status: z.enum(['new', 'learning', 'review', 'suspended']),
  fsrs: fsrsSchema,
  lastAttemptId: z.string().nullable(),
  createdAt: ms,
  updatedAt: ms,
  deviceId: z.string(),
});

export const attemptSchema = z.object({
  id: z.string().min(1),
  userId: z.string().min(1),
  deviceId: z.string(),
  sessionId: z.string().min(1),
  moduleId: z.string().min(1),
  mechanicId: z.string().min(1),
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  itemRef: z.string().min(1),
  lexiconRefs: z.array(z.string()),
  modifiers: z.array(z.string()),
  expected: z.string(),
  promptKey: z.string(),
  answer: z.string().nullable(),
  result: z.enum(['correct', 'wrong', 'skipped']),
  checkedBy: z.enum(['auto', 'self']),
  /** Время до ответа обязательно (ограничитель 10, C-08). */
  responseMs: z.number().finite().nonnegative(),
  rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  shownAt: ms,
  answeredAt: ms,
  appVersion: z.string(),
  contentVersion: z.string(),
});

export const sessionSchema = z.object({
  ...common,
  moduleId: z.string().min(1),
  startedAt: ms,
  endedAt: ms.nullable(),
  plannedMs: z.number().nonnegative(),
  extendedMs: z.number().nonnegative(),
  /** Обычное 10 мин, короткое 5 мин, «только повторение» — без нового (ADR-0014 §5). */
  mode: z.enum(['normal', 'short', 'review']),
  seed: z.number().int().nonnegative(),
  status: z.enum(['active', 'finished', 'abandoned']),
  appVersion: z.string(),
});

export const settingSchema = z.object({
  id: z.string().min(1),
  scope: z.enum(['device', 'user']),
  userId: z.string().nullable(),
  key: z.string().min(1),
  value: z.unknown(),
  updatedAt: ms,
  deviceId: z.string(),
});

export type ItemRecord = z.infer<typeof itemSchema>;
export type KnowledgeRecord = z.infer<typeof knowledgeSchema>;
export type AttemptRecord = z.infer<typeof attemptSchema>;
export type SessionRecord = z.infer<typeof sessionSchema>;
export type SettingRecord = z.infer<typeof settingSchema>;
