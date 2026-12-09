import type {
  Collocation,
  Construction,
  Irregular,
  ModifierInfo,
  RuVerb,
  Subject,
  Variant,
} from '../content-schema.ts';
import type { Grammar } from './assemble.ts';
import type { Filler, NounFiller, VerbFiller } from './fillers.ts';
import { irregularTable } from './morphology.ts';

/**
 * Учебные данные для тестов сборщика — до появления контента R-01.
 * Грамматика — такая же, как в content/constructions/grammar (кусок).
 */

export const SUBJECTS: Subject[] = [
  { id: 'i', en: 'I', ru: 'я', ruForm: 'm', ruDat: 'мне', person: 1, number: 'sg' },
  { id: 'you', en: 'you', ru: 'ты', ruForm: 'm', ruDat: 'тебе', person: 2, number: 'sg' },
  { id: 'he', en: 'he', ru: 'он', ruForm: 'm', ruDat: 'ему', person: 3, number: 'sg' },
  { id: 'she', en: 'she', ru: 'она', ruForm: 'f', ruDat: 'ей', person: 3, number: 'sg' },
  { id: 'we', en: 'we', ru: 'мы', ruForm: 'pl', ruDat: 'нам', person: 1, number: 'pl' },
  { id: 'they', en: 'they', ru: 'они', ruForm: 'pl', ruDat: 'им', person: 3, number: 'pl' },
];

const IRREGULAR: Irregular[] = [
  { base: 'be', past: 'was', pp: 'been', s: 'is', ing: 'being' },
  { base: 'have', past: 'had', pp: 'had', s: 'has' },
  { base: 'go', past: 'went', pp: 'gone' },
  { base: 'write', past: 'wrote', pp: 'written' },
  { base: 'admit', past: 'admitted', pp: 'admitted' },
];

const MODS: ModifierInfo[] = [
  { id: 'neg', marker: '[−]', hintRu: 'не' },
  { id: 'q', marker: '[?]', hintRu: '?' },
  { id: 'past', marker: '[YESTERDAY]', hintRu: 'вчера' },
];

/** Русские глаголы для подсказки (ADR-0021): только нужные тестам. */
const RU_VERBS: RuVerb[] = [
  { inf: 'хотеть', pres: ['хочу', 'хочешь', 'хочет', 'хотим', 'хотите', 'хотят'] },
  { inf: 'быть', pres: ['', '', '', '', '', ''], past: ['был', 'была', 'были'] },
  {
    inf: 'проверять',
    pres: ['проверяю', 'проверяешь', 'проверяет', 'проверяем', 'проверяете', 'проверяют'],
  },
  {
    inf: 'проверить',
    fut: ['проверю', 'проверишь', 'проверит', 'проверим', 'проверите', 'проверят'],
  },
];

export const GRAMMAR: Grammar = {
  irregular: irregularTable(IRREGULAR),
  modifiers: MODS,
  ruVerbs: new Map(RU_VERBS.map((v) => [v.inf, v])),
};

const variant = (v: Omit<Variant, 'examples'>): Variant => ({ ...v, examples: [] });

export const V = {
  wantTo: variant({
    id: 'cx.want-to.base',
    pattern: [{ slot: 'SUBJ' }, { verb: 'want', finite: true }, { text: 'to' }, { slot: 'ACT' }],
    slots: { SUBJ: { type: 'subject' }, ACT: { type: 'verb_phrase' } },
    modifiers: ['neg', 'q', 'past'],
    hint: '{SUBJ} {~хотеть} {ACT:neg}',
  }),
  beReady: variant({
    id: 'cx.be-adj.ready',
    pattern: [{ slot: 'SUBJ' }, { verb: 'be', finite: true }, { text: 'ready' }],
    slots: { SUBJ: { type: 'subject' } },
    modifiers: ['neg', 'q', 'past'],
    hint: '{SUBJ} {не} {~быть} {готов|готова|готовы}',
  }),
  can: variant({
    id: 'cx.can.base',
    pattern: [{ slot: 'SUBJ' }, { verb: 'can', finite: true }, { slot: 'ACT', form: 'base' }],
    slots: { SUBJ: { type: 'subject' }, ACT: { type: 'verb_phrase' } },
    modifiers: ['neg', 'q', 'past'],
    hint: '{SUBJ} мочь {ACT}',
  }),
  simple: variant({
    id: 'cx.present-simple.base',
    pattern: [{ slot: 'SUBJ' }, { slot: 'ACT', finite: true }],
    slots: { SUBJ: { type: 'subject' }, ACT: { type: 'verb_phrase' } },
    modifiers: ['neg', 'q', 'past'],
    hint: '{SUBJ} {ACT}',
  }),
  need: variant({
    id: 'cx.need-noun.base',
    pattern: [{ slot: 'SUBJ' }, { verb: 'need', finite: true }, { slot: 'OBJ' }],
    slots: { SUBJ: { type: 'subject' }, OBJ: { type: 'noun_phrase', det: 'a' } },
    modifiers: ['neg', 'q'],
    hint: '{SUBJ} нуждаться в {OBJ}',
  }),
  thanks: variant({
    id: 'cx.thank-you.base',
    pattern: [{ text: 'thank you' }],
    slots: {},
    modifiers: [],
    hint: 'спасибо',
  }),
} satisfies Record<string, Variant>;

export const subj = (id: string): Filler => ({
  kind: 'subject',
  subject: SUBJECTS.find((s) => s.id === id) as Subject,
});

export const vp = (verb: string, rest = '', ru = `${verb}-ru`): VerbFiller => ({
  kind: 'vp',
  verb,
  rest,
  ru,
  ref: `vp:${verb} ${rest}`.trim(),
});

export const np = (text: string, ru = `${text}-ru`, hasDet = false): NounFiller => ({
  kind: 'np',
  text,
  ru,
  hasDet,
  ref: `np:${text}`,
});

/** Учебная конструкция для тестов модуля (до контента R-01). */
export const cx = (
  id: string,
  variants: Variant[],
  over: Partial<Omit<Construction, 'variants'>> = {},
): Construction => ({
  id,
  cefr: 'A1',
  type: 'verb_pattern',
  priority: 10,
  frequency: 'core',
  title: id,
  meaning: id,
  explanation: id,
  variants,
  ...over,
});

/** Учебные словосочетания: 6 глагольных и 6 именных. */
export const COLLOCATIONS: Collocation[] = [
  ...[
    'check the logs',
    'fix the bug',
    'write a report',
    'go home',
    'call the team',
    'read the docs',
  ].map((s): Collocation => {
    const [verb = '', ...rest] = s.split(' ');
    return {
      id: `col.${s.replace(/ /g, '-')}`,
      en: { verb, rest: rest.join(' ') },
      ru: `${s}-ru`,
      slotTypes: ['verb_phrase'],
    };
  }),
  ...['the report', 'a laptop', 'the ticket', 'a break', 'the answer', 'a coffee'].map(
    (s): Collocation => ({
      id: `col.${s.replace(/ /g, '-')}`,
      en: { text: s },
      ru: `${s}-ru`,
      slotTypes: ['noun_phrase'],
    }),
  ),
];
