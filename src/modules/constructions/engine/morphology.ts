import type { Irregular, VerbForm } from '../content-schema.ts';

/**
 * Формы английского глагола (ADR-0006): правила написания — здесь,
 * неправильные глаголы — таблица из контента (grammar/irregular-verbs.json).
 * Английская морфология детерминированная — нейросеть не нужна.
 */

export type IrregularTable = ReadonlyMap<string, Irregular>;

export function irregularTable(list: readonly Irregular[]): IrregularTable {
  return new Map(list.map((v) => [v.base, v]));
}

const VOWEL = /[aeiou]/;
const isVowel = (c: string | undefined) => !!c && VOWEL.test(c);

/** Один слог, «согласная-гласная-согласная» на конце (stop, plan) — согласная удваивается. */
function doublesFinal(base: string): boolean {
  if (!/[a-z]$/.test(base) || /[wxy]$/.test(base)) return false;
  const syllables = base.match(/[aeiouy]+/g)?.length ?? 0;
  const n = base.length;
  return (
    syllables === 1 &&
    n >= 3 &&
    !isVowel(base[n - 1]) &&
    isVowel(base[n - 2]) &&
    !isVowel(base[n - 3])
  );
}

function sForm(base: string): string {
  if (/(s|x|z|ch|sh|o)$/.test(base)) return `${base}es`;
  if (/[^aeiou]y$/.test(base)) return `${base.slice(0, -1)}ies`;
  return `${base}s`;
}

function edForm(base: string): string {
  if (base.endsWith('e')) return `${base}d`;
  if (/[^aeiou]y$/.test(base)) return `${base.slice(0, -1)}ied`;
  if (doublesFinal(base)) return `${base}${base.at(-1)}ed`;
  return `${base}ed`;
}

function ingForm(base: string): string {
  if (base.endsWith('ie')) return `${base.slice(0, -2)}ying`;
  if (/[^eoy]e$/.test(base) && base !== 'be') return `${base.slice(0, -1)}ing`;
  if (doublesFinal(base)) return `${base}${base.at(-1)}ing`;
  return `${base}ing`;
}

/** Форма глагола. «be» и «have» — свои формы в таблице неправильных глаголов. */
export function verbForm(base: string, form: VerbForm, irregular: IrregularTable): string {
  const irr = irregular.get(base);
  switch (form) {
    case 'base':
      return base;
    case 's':
      return irr?.s ?? sForm(base);
    case 'past':
      return irr?.past ?? edForm(base);
    case 'pp':
      return irr?.pp ?? edForm(base);
    case 'ing':
      return irr?.ing ?? ingForm(base);
  }
}

/** Модальные глаголы: без -s, отрицание и вопрос без do. Прошедшее есть только у can. */
export const MODALS: Readonly<Record<string, { neg: string; past?: string; pastNeg?: string }>> = {
  can: { neg: "can't", past: 'could', pastNeg: "couldn't" },
  could: { neg: "couldn't" },
  must: { neg: "mustn't" },
  should: { neg: "shouldn't" },
  will: { neg: "won't" },
  would: { neg: "wouldn't" },
  may: { neg: 'may not' },
  might: { neg: 'might not' },
};
