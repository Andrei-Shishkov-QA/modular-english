/**
 * Нормализация словаря (C-62, ADR-0011): ключи против дублей и разбор перевода на значения.
 * Чистые функции.
 */

const APOSTROPHES = /[‘’ʼ`´]/g;
const PARENS = /\s*\([^)]*\)\s*/g;

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Это целое предложение, а не слово или словосочетание («I knew it!», «She is very talented, …»). */
export function isSentence(en: string): boolean {
  const t = squash(en.replace(PARENS, ' '));
  if (/[.!?]$/.test(t)) return true;
  return /^[A-Z]/.test(t) && t.split(' ').length >= 3;
}

/**
 * Ключ английской стороны: регистр, кавычки-апострофы, пробелы, пояснения в скобках,
 * знаки в конце и частица «to» в начале не различаются.
 * «Get over (she got over)» = «get over»; «to remain» = «remain».
 */
export function enKey(en: string): string {
  let t = en.replace(APOSTROPHES, "'").replace(PARENS, ' ').toLowerCase();
  t = squash(t).replace(/[.!?,;:]+$/, '');
  if (t.startsWith('to ') && t.length > 3) t = t.slice(3);
  return squash(t);
}

/** Ключ русского значения: регистр, ё/е, пробелы и знаки по краям не различаются. */
export function ruKey(ru: string): string {
  return squash(ru.toLowerCase().replace(/ё/g, 'е'))
    .replace(/^[.,;:!?\s]+|[.,;:!?\s]+$/g, '')
    .trim();
}

export interface Sense {
  ru: string;
  ruKey: string;
  note?: string;
}

/** Разделить строку по разделителям вне скобок. */
function splitTopLevel(s: string, seps: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (depth === 0 && seps.includes(ch)) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

function toSense(part: string): Sense | null {
  const notes = [...part.matchAll(/\(([^)]*)\)/g)].map((m) => squash(m[1] ?? '')).filter(Boolean);
  const ru = squash(part.replace(PARENS, ' ')).replace(/[.;:,]+$/, '');
  if (!ru) return null;
  const sense: Sense = { ru, ruKey: ruKey(ru) };
  if (notes.length > 0) sense.note = notes.join('; ');
  return sense;
}

/**
 * Перевод → значения. «проблема; задача (в трекере)» → «проблема» + «задача» с пометкой.
 * У предложения перевод — одно значение: запятые там — часть фразы.
 */
/** Придаточное после запятой — продолжение фразы, а не новое значение: «лучшее, что когда-либо было». */
const CLAUSE =
  /^\s*(что|который|которая|которое|которые|чтобы|как|где|когда|если|хотя|но|а|и|или)\s/i;

export function splitSenses(back: string, sentence: boolean): Sense[] {
  const raw = sentence ? [back] : splitTopLevel(back, ',;');
  const parts: string[] = [];
  for (const p of raw) {
    if (parts.length > 0 && CLAUSE.test(p)) parts[parts.length - 1] += `,${p}`;
    else parts.push(p);
  }
  const senses = parts.map(toSense).filter((x): x is Sense => x !== null);
  return senses.filter((x, i) => senses.findIndex((y) => y.ruKey === x.ruKey) === i);
}
