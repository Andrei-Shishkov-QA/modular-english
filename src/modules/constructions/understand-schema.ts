import { z } from 'zod';

/**
 * «Понять» конструкцию (ADR-0024): задания на понимание перед карточками.
 * Файл `understand/<конструкция>.json`: справка тезисами и шаги «Выбери шаблон»,
 * «Устройство», «Вопросник». Ответы — только тапами.
 */

/** Пометка объяснения: Правило · Просто запомни · Не путать · Частая ошибка. */
export const NOTE_TAGS = ['rule', 'remember', 'dontmix', 'mistake'] as const;

const id = z.string().regex(/^[a-z]+\.[a-z0-9]+$/);

/** Один верный из нескольких. Верный — ПЕРВЫЙ в options; на экране варианты перемешаны. */
export const choiceTaskSchema = z.strictObject({
  id,
  type: z.literal('choice'),
  /** Что на экране: русская фраза или вопрос. Вариант «cx.…» показывается названием конструкции. */
  ask: z.string().min(1),
  options: z.array(z.string().min(1)).min(2).max(4),
  tag: z.enum(NOTE_TAGS),
  /** Одна строка «почему» после ответа. */
  why: z.string().min(1),
  /** «Подробнее» — тезисы в свёрнутом блоке. */
  more: z.array(z.string().min(1)).optional(),
});

/** Собрать фразу из плашек по порядку; лишние плашки — для выбора. */
export const buildTaskSchema = z.strictObject({
  id,
  type: z.literal('build'),
  ask: z.string().min(1),
  chips: z.array(z.string().min(1)).min(2),
  answer: z.array(z.string().min(1)).min(1),
  why: z.string().min(1),
});

/** Отметить всё подходящее. */
export const multiTaskSchema = z.strictObject({
  id,
  type: z.literal('multi'),
  ask: z.string().min(1),
  items: z
    .array(z.strictObject({ text: z.string().min(1), ok: z.boolean(), why: z.string().optional() }))
    .min(2),
});

export const taskSchema = z.discriminatedUnion('type', [
  choiceTaskSchema,
  buildTaskSchema,
  multiTaskSchema,
]);

export const STEP_IDS = ['pick', 'parts', 'quiz'] as const;

export const understandFileSchema = z.strictObject({
  construction: z.string().startsWith('cx.'),
  /** Справка: тезисы, по одному на строку. */
  info: z.array(z.string().min(1)).min(1),
  steps: z
    .array(
      z.strictObject({
        id: z.enum(STEP_IDS),
        title: z.string().min(1),
        groups: z
          .array(
            z.strictObject({
              id: z.string().min(1),
              title: z.string().optional(),
              /** Одна строка сверху: что сделать. */
              do: z.string().min(1),
              /** ⓘ — зачем это тебе. */
              why: z.string().min(1),
              tasks: z.array(taskSchema).min(1),
            }),
          )
          .min(1),
      }),
    )
    .min(1),
});

export type NoteTag = (typeof NOTE_TAGS)[number];
export type UTask = z.infer<typeof taskSchema>;
export type ChoiceTask = z.infer<typeof choiceTaskSchema>;
export type BuildTask = z.infer<typeof buildTaskSchema>;
export type MultiTask = z.infer<typeof multiTaskSchema>;
export type UnderstandFile = z.infer<typeof understandFileSchema>;
export type UStep = UnderstandFile['steps'][number];
export type UStepId = (typeof STEP_IDS)[number];
