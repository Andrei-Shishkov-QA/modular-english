import { z } from 'zod';
import { understandFileSchema } from './understand-schema.ts';

/**
 * Схемы контента модуля конструкций (ADR-0006, уточнения — ADR-0013).
 * Из них же генерируются JSON Schema в content/schema/ (подсказки в редакторе)
 * и по ним проверяет файлы scripts/validate-content.
 * Импорты — с расширением .ts: этот файл читает и скрипт под Node.
 */

export const SLOT_TYPES = ['subject', 'verb_phrase', 'noun_phrase'] as const;
export const VERB_FORMS = ['base', 's', 'past', 'pp', 'ing'] as const;
export const MODIFIERS = ['neg', 'q', 'past'] as const;
export const CONSTRUCTION_TYPES = [
  'verb_form',
  'sentence_pattern',
  'verb_pattern',
  'collocation',
  'formula',
  'linker',
] as const;

const id = z.string().regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/, 'латиница, цифры, точки и дефисы');

export const partSchema = z.union([
  z.strictObject({ text: z.string().min(1) }),
  z.strictObject({
    slot: z.string().regex(/^[A-Z][A-Z0-9_]*$/, 'имя слота — ЗАГЛАВНЫМИ'),
    form: z.enum(VERB_FORMS).optional(),
    finite: z.literal(true).optional(),
  }),
  z.strictObject({ verb: z.string().min(1), finite: z.literal(true).optional() }),
]);

export const slotSchema = z.strictObject({
  type: z.enum(SLOT_TYPES),
  /** Артикль для слов пользователя в noun_phrase: a/an, the или без артикля. */
  det: z.enum(['a', 'the', 'none']).optional(),
  /** Ограничить подлежащие (id из subjects.json), например только «I». */
  only: z.array(z.string()).optional(),
});

export const exampleSchema = z.strictObject({
  en: z.string().min(1),
  ru: z.string().min(1),
  source: z.strictObject({
    type: z.literal('tatoeba'),
    enId: z.number().int(),
    ruId: z.number().int(),
    author: z.string(),
    license: z.string(),
  }),
});

export const variantSchema = z.strictObject({
  id,
  pattern: z.array(partSchema).min(1),
  slots: z.record(z.string(), slotSchema),
  modifiers: z.array(z.enum(MODIFIERS)),
  /**
   * Русская подсказка в начальной форме (C-44): «{SUBJ} хотеть {ACT}».
   * `{SUBJ:dat}` — дательный падеж («мне нужно»); `{ACT:impf}` — несовершенный вид
   * («любить проверять логи»; в прошедшем — совершенный); `{готов|готова|готовы}` — форма
   * по подлежащему (м | ж | мн).
   */
  hint: z.string().min(1),
  listen: z.strictObject({ youglish: z.string().min(1) }).optional(),
  examples: z.array(exampleSchema),
  retired: z.literal(true).optional(),
  /**
   * Этап 1 «Форма» (ADR-0014): 4 самых простых словосочетания (id из collocations.json),
   * на которых конструкция учится, пока не закрепится форма.
   */
  firstFillers: z.array(id).optional(),
  note: z.string().optional(),
});

/** Частота в живой речи, независимо от уровня (ADR-0014): ядро / часто / можно позже. */
export const FREQUENCIES = ['core', 'common', 'later'] as const;

export const constructionSchema = z.strictObject({
  $schema: z.string().optional(),
  id,
  cefr: z.enum(['A1', 'A2', 'B1', 'B2']),
  type: z.enum(CONSTRUCTION_TYPES),
  priority: z.number().int().min(1),
  frequency: z.enum(FREQUENCIES),
  /** На следующих уровнях обычно говорят иначе: «Can I…?» → «Could you…?» (ADR-0014). */
  evolvesTo: z
    .array(z.strictObject({ id, cefr: z.enum(['A1', 'A2', 'B1', 'B2']), note: z.string().min(1) }))
    .optional(),
  /** Название человеческими словами: «Какой ты: готов, занят» (v0.2). */
  title: z.string().min(1),
  /** Название, как в учебниках: «to be + adjective» (ADR-0025) — главное на экранах. */
  name: z.string().min(1).optional(),
  /** Одна строка по-русски под названием: «Сказать, какой кто-то или что-то». */
  subtitle: z.string().min(1).optional(),
  /** Грамматическое название: «be + прилагательное». */
  grammar: z.string().min(1).optional(),
  /** Формула простыми словами для карточки: «кто + am / is / are + какой». */
  formula: z.string().min(1).optional(),
  meaning: z.string().min(1),
  explanation: z.string().min(1),
  /** «Что можно сказать» (ADR-0025): варианты употребления, 2–6, плашками 2×N. */
  uses: z
    .array(z.strictObject({ label: z.string().min(1), en: z.string().min(1) }))
    .min(2)
    .max(6)
    .optional(),
  variants: z.array(variantSchema).min(1),
  note: z.string().optional(),
});

export const collocationSchema = z.strictObject({
  id,
  en: z.union([
    z.strictObject({ verb: z.string().min(1), rest: z.string().optional() }),
    z.strictObject({ text: z.string().min(1) }),
  ]),
  /** По-русски в начальной форме: «проверить логи» (C-44). */
  ru: z.string().min(1),
  /** Несовершенный вид — для привычного и длящегося: «проверять логи» (`{ACT:impf}` в hint). */
  ruImpf: z.string().min(1).optional(),
  /** Род существительного для согласования: «нужен ноутбук», «нужна квартира» (v0.2). */
  ruGender: z.enum(['m', 'f', 'n', 'pl']).optional(),
  /** Винительный падеж, если отличается: «хотел бы бутылку воды». */
  ruAcc: z.string().min(1).optional(),
  slotTypes: z.array(z.enum(['verb_phrase', 'noun_phrase'])).min(1),
  topics: z.array(z.string()).optional(),
  cefr: z.enum(['A1', 'A2', 'B1', 'B2']).optional(),
});

export const subjectSchema = z.strictObject({
  id,
  en: z.string().min(1),
  ru: z.string().min(1),
  /** Для согласования подсказки: «мы готовы», «она готова» (v0.1.1). «я», «ты» — мужской род. */
  ruForm: z.enum(['m', 'f', 'pl']),
  /** Дательный падеж: «мне нужно», «ей нужно». */
  ruDat: z.string().min(1),
  person: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  number: z.enum(['sg', 'pl']),
});

export const modifierSchema = z.strictObject({
  id: z.enum(MODIFIERS),
  /** Метка на экране мутации: [−], [?], [YESTERDAY]. */
  marker: z.string().min(1),
  /** Пометка в русской подсказке: «не», «вчера»; для вопроса — «?» в конце. */
  hintRu: z.string().min(1),
});

export const irregularSchema = z.strictObject({
  base: z.string().min(1),
  past: z.string().min(1),
  pp: z.string().min(1),
  s: z.string().optional(),
  ing: z.string().optional(),
});

/** Формы русского глагола для естественной подсказки (v0.2, ADR-0021). */
const six = z.array(z.string()).length(6);
export const ruVerbSchema = z.strictObject({
  inf: z.string().min(1),
  /** Настоящее: я, ты, он/она, мы, вы, они. */
  pres: six.optional(),
  /** Будущее совершенного вида — в том же порядке. */
  fut: six.optional(),
  /** Прошедшее: м, ж, мн. Нет — по правилу «-ть → -л». */
  past: z.array(z.string()).length(3).optional(),
});

/**
 * Карточки конструкции (ADR-0023): готовые проверенные пары «английский — русский».
 * Файл `cards/<конструкция>.json`; ровно 40 карточек, разные лица и формы.
 */
export const CARD_TAGS = ['i', 'you', 'he', 'she', 'it', 'we', 'they', 'neg', 'q', 'past'] as const;
export const cardSchema = z.strictObject({
  /** «be-adj.01» — не меняется, к нему привязан прогресс. */
  id: z.string().regex(/^[a-z0-9-]+\.\d{2}$/),
  en: z.string().min(2),
  ru: z.string().min(2),
  /** Кто (одно лицо) и формы: «не», вопрос, «вчера». */
  tags: z.array(z.enum(CARD_TAGS)).min(1),
});
export const cardsFileSchema = z.strictObject({
  construction: z.string().startsWith('cx.'),
  cards: z.array(cardSchema),
});

export const FILE_SCHEMAS = {
  construction: constructionSchema,
  collocations: z.array(collocationSchema),
  subjects: z.array(subjectSchema),
  modifiers: z.array(modifierSchema),
  'irregular-verbs': z.array(irregularSchema),
  'ru-verbs': z.array(ruVerbSchema),
  cards: cardsFileSchema,
  understand: understandFileSchema,
} as const;

export type Part = z.infer<typeof partSchema>;
export type SlotSpec = z.infer<typeof slotSchema>;
export type Variant = z.infer<typeof variantSchema>;
export type Construction = z.infer<typeof constructionSchema>;
export type Collocation = z.infer<typeof collocationSchema>;
export type Subject = z.infer<typeof subjectSchema>;
export type ModifierInfo = z.infer<typeof modifierSchema>;
export type Irregular = z.infer<typeof irregularSchema>;
export type RuVerb = z.infer<typeof ruVerbSchema>;
export type Card = z.infer<typeof cardSchema>;
export type CardsFile = z.infer<typeof cardsFileSchema>;
export type Modifier = (typeof MODIFIERS)[number];
export type Frequency = (typeof FREQUENCIES)[number];
export type VerbForm = (typeof VERB_FORMS)[number];
