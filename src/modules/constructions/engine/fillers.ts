import type { Collocation, SlotSpec, Subject } from '../content-schema.ts';

/**
 * Что подставляется в слоты: подлежащее, именная группа, глагольная группа.
 * Источники — словосочетания из контента и слова пользователя из словаря (C-43, C-82).
 */

export interface NounFiller {
  kind: 'np';
  /** Род для согласования в подсказке; нет (свои слова) — «нужно: …». */
  ruGender?: 'm' | 'f' | 'n' | 'pl';
  /** Винительный падеж, если отличается: «бутылку воды». */
  ruAcc?: string;
  /** Слово как есть, без артикля: артикль ставится по слоту. Готовые группы («the logs») — с ним. */
  text: string;
  ru: string;
  /** Уже с артиклем или определителем (из контента) — артикль не добавлять. */
  hasDet: boolean;
  ref: string;
}

export interface VerbFiller {
  kind: 'vp';
  verb: string;
  rest: string;
  ru: string;
  /** Несовершенный вид, если есть в контенте: «проверять логи». */
  ruImpf?: string;
  ref: string;
}

export interface SubjectFiller {
  kind: 'subject';
  subject: Subject;
}

export type Filler = NounFiller | VerbFiller | SubjectFiller;

/** Словосочетание из контента → заполнители по его типам слотов. */
export function fromCollocation(c: Collocation): (NounFiller | VerbFiller)[] {
  const ref = `constructions:${c.id}`;
  if ('verb' in c.en) {
    const vp: VerbFiller = { kind: 'vp', verb: c.en.verb, rest: c.en.rest ?? '', ru: c.ru, ref };
    if (c.ruImpf) vp.ruImpf = c.ruImpf;
    return [vp];
  }
  const np: NounFiller = { kind: 'np', text: c.en.text, ru: c.ru, hasDet: true, ref };
  if (c.ruGender) np.ruGender = c.ruGender;
  if (c.ruAcc) np.ruAcc = c.ruAcc;
  return [np];
}

/** Минимум полей записи словаря, нужный сборщику (структурно совместим с LexiconEntry). */
export interface LexiconLike {
  id: string;
  enKey: string;
  senses: readonly { ru: string }[];
  slotTags: readonly string[];
}

/** Слово пользователя → заполнитель: сущ. — в noun_phrase, глагол — в verb_phrase (первое слово — глагол). */
export function fromLexicon(item: LexiconLike): (NounFiller | VerbFiller)[] {
  const ru = item.senses[0]?.ru ?? '';
  const out: (NounFiller | VerbFiller)[] = [];
  if (item.slotTags.includes('noun_phrase')) {
    out.push({ kind: 'np', text: item.enKey, ru, hasDet: false, ref: item.id });
  }
  if (item.slotTags.includes('verb_phrase')) {
    const [verb = '', ...rest] = item.enKey.split(' ');
    out.push({ kind: 'vp', verb, rest: rest.join(' '), ru, ref: item.id });
  }
  return out;
}

const AN_EXCEPTIONS = /^(hour|honest|honou?r|heir)/;
const A_EXCEPTIONS = /^(uni|use|usu|euro|one|once|u[bcfgkmrst][aeiou])/;

/** a или an по звучанию первой буквы (с частыми исключениями). */
export function indefinite(word: string): 'a' | 'an' {
  const w = word.toLowerCase();
  if (AN_EXCEPTIONS.test(w)) return 'an';
  if (A_EXCEPTIONS.test(w)) return 'a';
  return /^[aeiou]/.test(w) ? 'an' : 'a';
}

/** Похоже на множественное число: guidelines, crops (но не bus, analysis, glass). */
export function looksPlural(word: string): boolean {
  const last = word.toLowerCase().split(' ').at(-1) ?? '';
  return /s$/.test(last) && !/(ss|us|is|ics)$/.test(last);
}

/** Именная группа для слота: слово пользователя получает артикль слота. */
export function nounPhrase(f: NounFiller, slot: SlotSpec): string {
  if (f.hasDet) return f.text;
  const det = slot.det ?? 'none';
  if (det === 'none') return f.text;
  if (det === 'the') return `the ${f.text}`;
  return looksPlural(f.text) ? f.text : `${indefinite(f.text)} ${f.text}`;
}
