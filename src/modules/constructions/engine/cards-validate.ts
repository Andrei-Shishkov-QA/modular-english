import type { Card } from '../content-schema.ts';
import { normalizeAnswer } from './normalize.ts';

/**
 * Проверка базы карточек (ADR-0023): ровно 40, без повторов, все лица и формы,
 * пунктуация совпадает с пометками. Ошибка — сборка красная, на сайт не попадёт.
 */

export const CARDS_PER_CONSTRUCTION = 40;
const SUBJECTS = ['i', 'you', 'he', 'she', 'it', 'we', 'they'] as const;
/** Сколько карточек нужно с каждой формой, чтобы конструкция была видна со всех сторон. */
const MIN_FORM = { plain: 8, neg: 5, q: 5, past: 5 } as const;
const MAX_WORDS = 12;
export type CardForm = 'neg' | 'q' | 'past';
const ALL_FORMS: ReadonlySet<CardForm> = new Set(['neg', 'q', 'past']);

export function checkCards(
  construction: string,
  cards: readonly Card[],
  known: ReadonlySet<string>,
  /** Формы, которые есть у конструкции (modifiers её вариантов); у will нет «вчера». */
  forms: ReadonlySet<CardForm> = ALL_FORMS,
): string[] {
  const errors: string[] = [];
  const add = (m: string) => errors.push(`cards ${construction}: ${m}`);
  if (!known.has(construction)) add('такой конструкции нет в пакете');
  if (cards.length !== CARDS_PER_CONSTRUCTION) {
    add(`карточек ${cards.length}, нужно ровно ${CARDS_PER_CONSTRUCTION}`);
  }

  const prefix = construction.replace(/^cx\./, '');
  const dup = (what: string, key: (c: Card) => string) => {
    const seen = new Map<string, string>();
    for (const c of cards) {
      const k = key(c);
      const was = seen.get(k);
      if (was) add(`${c.id}: ${what} повторяет ${was}`);
      else seen.set(k, c.id);
    }
  };
  dup('id', (c) => c.id);
  dup('английская фраза', (c) => normalizeAnswer(c.en));
  dup('русская фраза', (c) => c.ru.toLowerCase().replace(/[.?!]/g, '').trim());

  for (const c of cards) {
    if (!c.id.startsWith(`${prefix}.`)) add(`${c.id}: id должен начинаться с «${prefix}.»`);
    const who = c.tags.filter((t) => (SUBJECTS as readonly string[]).includes(t));
    if (who.length !== 1) add(`${c.id}: нужно ровно одно лицо в tags (i, you, he…)`);
    const q = c.tags.includes('q');
    if (q !== c.en.trim().endsWith('?')) add(`${c.id}: вопрос ⇔ «?» в конце английской фразы`);
    if (q !== c.ru.trim().endsWith('?')) add(`${c.id}: вопрос ⇔ «?» в конце русской фразы`);
    if (!/[.?!]$/.test(c.en.trim()) || !/[.?!]$/.test(c.ru.trim())) {
      add(`${c.id}: фраза должна заканчиваться знаком препинания`);
    }
    if (c.en.trim().split(/\s+/).length > MAX_WORDS) add(`${c.id}: длиннее ${MAX_WORDS} слов`);
    for (const t of c.tags) {
      if ((ALL_FORMS as ReadonlySet<string>).has(t) && !forms.has(t as CardForm)) {
        add(`${c.id}: формы «${t}» у конструкции нет`);
      }
    }
  }

  const count = (pred: (c: Card) => boolean) => cards.filter(pred).length;
  const plain = count((c) => !c.tags.some((t) => t === 'neg' || t === 'q' || t === 'past'));
  const counts = {
    plain,
    neg: count((c) => c.tags.includes('neg')),
    q: count((c) => c.tags.includes('q')),
    past: count((c) => c.tags.includes('past')),
  };
  for (const [form, min] of Object.entries(MIN_FORM)) {
    if (form !== 'plain' && !forms.has(form as CardForm)) continue;
    const have = counts[form as keyof typeof counts];
    if (have < min) add(`форма «${form}»: ${have} карточек, нужно не меньше ${min}`);
  }
  const people = new Set(
    cards.flatMap((c) => c.tags.filter((t) => t !== 'neg' && t !== 'q' && t !== 'past')),
  );
  if (people.size < 5) add(`лиц ${people.size}, нужно не меньше 5 из 7`);
  return errors;
}
