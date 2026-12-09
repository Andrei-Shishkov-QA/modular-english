import type { Modifier, ModifierInfo, RuVerb, Variant } from '../content-schema.ts';
import type { Filler, SubjectFiller, VerbFiller } from './fillers.ts';

/**
 * Русская фраза задания (ADR-0021): естественная, со спряжением — «Вчера ты был готов?».
 *
 * Плейсхолдеры шаблона:
 * - {SUBJ}, {SUBJ:dat} — подлежащее: «ты», «тебе»;
 * - {~мочь} — служебный глагол по лицу и времени: «можешь», «мог»;
 * - {ACT} / {ACT:impf} — действие в начальной форме: «проверить» / «проверять»;
 * - {ACT:neg} — «проверить», но с «не» — «проверять» (не хочу проверять);
 * - {OBJ:acc} — дополнение в винительном: «бутылку воды»;
 * - {ACT:pres} — действие по лицу (несов. вид); во «вчера» — прошедшее: «проверил», с «не» — «не проверял»;
 * - {ACT:fut} — будущее: «проверишь», «будешь пить»;
 * - {м|ж|мн} — по подлежащему; {м|ж|ср|мн@OBJ}, {~быть@OBJ} — по роду дополнения;
 * - {не} — где стоит «не» (нет — сразу после подлежащего).
 * Нет форм в словаре (свои слова) — начальная форма: фраза понятна, метки «вчера», «не» рядом.
 */

/** Что нужно подсказке из грамматики пакета (часть Grammar из assemble.ts). */
export interface HintGrammar {
  modifiers: readonly ModifierInfo[];
  ruVerbs?: ReadonlyMap<string, RuVerb>;
}

const GENDER = { m: 0, f: 1, n: 2, pl: 3 } as const;
const BE_BY_GENDER = ['был', 'была', 'было', 'были'];
const WILL = ['буду', 'будешь', 'будет', 'будем', 'будете', 'будут'];
/** Склейка «нужно: такси», когда род дополнения неизвестен. */
const GLUE = '\u0000';

export function hintFor(
  variant: Variant,
  fillers: Readonly<Record<string, Filler>>,
  mods: readonly Modifier[],
  grammar: HintGrammar,
): string {
  const verbs = grammar.ruVerbs ?? new Map();
  const subject = Object.values(fillers).find((f): f is SubjectFiller => f.kind === 'subject');
  const past = mods.includes('past');
  const person = personIndex(subject);
  const pastIx = { m: 0, f: 1, pl: 2 }[subject?.subject.ruForm ?? 'm'];
  const info = (m: Modifier) => grammar.modifiers.find((x) => x.id === m)?.hintRu ?? m;

  const pres = (inf: string) => verbs.get(inf)?.pres?.[person];
  const pastOf = (inf: string) => verbs.get(inf)?.past?.[pastIx] ?? rulePast(inf, pastIx);
  /** Глагол в начале фразы — по лицу и времени, остальное как есть. */
  const finite = (phrase: string, form: (head: string) => string | undefined) => {
    const [head = '', ...rest] = phrase.split(' ');
    const word = form(head);
    return word === undefined ? phrase : [word, ...rest].join(' ');
  };

  let template = variant.hint;
  if (!template.includes('{не}')) template = template.replace(/(\{SUBJ[^}]*\})/, '$1 {не}');

  const body = template.replace(/\{([^}]*)\}/g, (whole, inner: string) => {
    if (inner === 'не') return mods.includes('neg') ? info('neg') : '';
    const [spec = '', agree] = inner.split('@');
    const gender = agree ? agreeOf(fillers[agree]) : undefined;
    if (spec.includes('|')) {
      const forms = spec.split('|');
      if (agree)
        return gender === undefined ? `${forms[2] ?? ''}${GLUE}` : (forms[GENDER[gender]] ?? whole);
      return forms[pastIx] ?? whole;
    }
    if (spec.startsWith('~')) {
      const inf = spec.slice(1);
      if (agree) return past ? (BE_BY_GENDER[gender === undefined ? 2 : GENDER[gender]] ?? '') : '';
      return (past ? pastOf(inf) : pres(inf)) ?? inf;
    }
    const [slot = '', kase] = spec.split(':');
    const f = fillers[slot];
    if (!f) return whole;
    if (f.kind === 'subject') return kase === 'dat' ? f.subject.ruDat : f.subject.ru;
    if (f.kind === 'np') return kase === 'acc' ? (f.ruAcc ?? f.ru) : f.ru;
    const neg = mods.includes('neg');
    return verbPhrase(f, kase, { past, neg, person, pres, pastOf, finite, verbs });
  });

  const text = body
    .replace(/\s+/g, ' ')
    .replace(new RegExp(`${GLUE}\\s*`, 'g'), ': ')
    .trim();
  const full = past ? `${info('past')} ${text}` : text;
  return capitalize(full) + (mods.includes('q') ? info('q') : '.');
}

function verbPhrase(
  f: VerbFiller,
  kase: string | undefined,
  c: {
    past: boolean;
    neg: boolean;
    person: number;
    pres: (inf: string) => string | undefined;
    pastOf: (inf: string) => string | undefined;
    finite: (phrase: string, form: (head: string) => string | undefined) => string;
    verbs: ReadonlyMap<string, RuVerb>;
  },
): string {
  const impf = f.ruImpf ?? f.ru;
  if (kase === 'impf' || (kase === 'neg' && c.neg)) return impf;
  if (kase === 'pres') {
    if (!c.past) return c.finite(impf, c.pres);
    // «Вчера я проверил логи», но «вчера я не проверял логи».
    return c.finite(c.neg ? impf : f.ru, c.pastOf);
  }
  if (kase === 'fut') {
    if (!f.ruImpf) return `${WILL[c.person] ?? ''} ${f.ru}`;
    return c.finite(f.ru, (head) => c.verbs.get(head)?.fut?.[c.person]);
  }
  return f.ru;
}

/** я, ты, он/она, мы, вы, они → 0…5. */
function personIndex(s: SubjectFiller | undefined): number {
  if (!s) return 2;
  const { person, number } = s.subject;
  return person - 1 + (number === 'pl' ? 3 : 0);
}

function agreeOf(f: Filler | undefined): keyof typeof GENDER | undefined {
  return f?.kind === 'np' ? f.ruGender : undefined;
}

/** Прошедшее по правилу: проверять → проверял/проверяла/проверяли; -ться → -лся. */
export function rulePast(inf: string, ix: number): string | undefined {
  const refl = /ться$/.test(inf);
  const m = /^(.*)ть(ся)?$/.exec(inf);
  if (!m) return undefined;
  const ends = refl ? ['лся', 'лась', 'лись'] : ['л', 'ла', 'ли'];
  return `${m[1] ?? ''}${ends[ix] ?? ''}`;
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
