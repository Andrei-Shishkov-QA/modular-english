/**
 * Нормализация ответа (ADR-0013): сокращения раскрываются, регистр и пунктуация
 * не важны. Эталон нормализуется тем же кодом — поэтому сравнение честное.
 */

const SPECIAL: [RegExp, string][] = [
  [/\bwon't\b/g, 'will not'],
  [/\bshan't\b/g, 'shall not'],
  [/\bcan't\b/g, 'can not'],
  [/\bcannot\b/g, 'can not'],
  [/\bain't\b/g, 'is not'],
  [/\b(it|he|she|that|what|there|here|who|where|how)'s\b/g, '$1 is'],
  [/\blet's\b/g, 'let us'],
];

const GENERAL: [RegExp, string][] = [
  [/n't\b/g, ' not'],
  [/'m\b/g, ' am'],
  [/'re\b/g, ' are'],
  [/'ve\b/g, ' have'],
  [/'ll\b/g, ' will'],
  [/'d\b/g, ' would'],
];

export function normalizeAnswer(text: string): string {
  let t = text
    .toLowerCase()
    .replace(/[‘’ʼ`´]/g, "'")
    .replace(/\s+/g, ' ');
  for (const [re, to] of [...SPECIAL, ...GENERAL]) t = t.replace(re, to);
  return t
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/(^|\s)'+|'+(\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface CheckResult {
  correct: boolean;
  /** Слова эталона, которых нет на своих местах в ответе, — подсветить на экране. */
  missing: string[];
}

/** Проверка ответа: совпадение после нормализации (C-46: при ответе вслух — самопроверка). */
export function checkAnswer(answer: string, expected: string): CheckResult {
  const a = normalizeAnswer(answer);
  const e = normalizeAnswer(expected);
  if (a === e) return { correct: true, missing: [] };
  const given = a.split(' ');
  const missing = e.split(' ').filter((w, i) => given[i] !== w);
  return { correct: false, missing };
}
