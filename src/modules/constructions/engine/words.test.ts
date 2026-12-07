import { describe, expect, it } from 'vitest';
import type { AttemptLike } from './stages.ts';
import { COLLOCATIONS, SUBJECTS, V } from './test-kit.ts';
import { T } from './thresholds.ts';
import { masteredRefs, simplicityOrder, wordsFor, type QueueItem } from './words.ts';

let n = 0;
const item = (en: string, over: Partial<QueueItem> = {}): QueueItem => ({
  id: `w${n++}`,
  enKey: en,
  kind: en.includes(' ') ? 'phrase' : 'word',
  senses: [{ ru: `${en}-ru` }],
  slotTags: ['noun_phrase'],
  createdAt: 1,
  origin: { type: 'duocards' },
  ...over,
});

const hit = (refs: string[], over: Partial<AttemptLike> = {}): AttemptLike => ({
  itemRef: 'constructions:cx.need-noun.base',
  mechanicId: 'slot',
  sessionId: 's',
  modifiers: [],
  lexiconRefs: refs,
  result: 'correct',
  responseMs: 2000,
  answeredAt: 0,
  ...over,
});

const masterAll = (refs: string[]) => refs.flatMap((r) => Array(T.WORD_MASTER_HITS).fill(hit([r])));

describe('простота слов', () => {
  it('импорт раньше → слово раньше фразы → короче → раньше в Duocards', () => {
    const list = [
      item('deadline'),
      item('get over'),
      item('bug'),
      item('tea', { createdAt: 2 }),
      item('cat', { origin: { type: 'duocards', publishedAt: '2024-02-01' } }),
      item('dog', { origin: { type: 'duocards', publishedAt: '2024-01-01' } }),
    ];
    expect(list.sort(simplicityOrder).map((i) => i.enKey)).toEqual([
      'bug',
      'dog',
      'cat',
      'deadline',
      'get over',
      'tea',
    ]);
  });

  it('освоено: WORD_MASTER_HITS быстрых верных; медленные и ошибки не считаются', () => {
    const xs = [hit(['a']), hit(['a']), hit(['b']), hit(['b'], { result: 'wrong' })];
    xs.push(hit(['c']), hit(['c'], { responseMs: T.WORD_MASTER_MS + 1 }));
    expect([...masteredRefs(xs)]).toEqual(['a']);
  });
});

describe('очередь слов по этапам (ADR-0014 §3)', () => {
  const users = ['bug', 'cat', 'dog', 'egg', 'fox', 'gym', 'hat'].map((w) => item(w));
  const base = { subjects: SUBJECTS, collocations: COLLOCATIONS, userWords: users, attempts: [] };

  it('этап 0 и разновидность без слотов слов — пусто', () => {
    expect(wordsFor({ ...base, variant: V.need, stage: 0 }).pools.nouns).toEqual([]);
    expect(wordsFor({ ...base, variant: V.thanks, stage: 2 }).pools.nouns).toEqual([]);
  });

  it('этап 1: firstFillers; без них — первые подходящие словосочетания; без контента — свои слова', () => {
    const named = { ...V.need, firstFillers: ['col.a-break', 'col.the-ticket'] };
    expect(wordsFor({ ...base, variant: named, stage: 1 }).pools.nouns.map((f) => f.text)).toEqual([
      'a break',
      'the ticket',
    ]);
    const plain = wordsFor({ ...base, variant: V.need, stage: 1 }).pools.nouns;
    expect(plain).toHaveLength(T.FIRST_FILLERS);
    expect(plain.every((f) => f.ref.startsWith('constructions:col.'))).toBe(true);
    const own = wordsFor({ ...base, collocations: [], variant: V.need, stage: 1 }).pools.nouns;
    expect(own.map((f) => f.text)).toEqual(['bug', 'cat', 'dog', 'egg']);
  });

  it('этап 2: +3 своих слова; следующая порция — когда текущие освоены', () => {
    const s0 = wordsFor({ ...base, variant: V.need, stage: 2 });
    expect(s0.pools.nouns).toHaveLength(T.FIRST_FILLERS + T.WORD_BATCH);
    expect(s0.learning).toEqual(users.slice(0, 3).map((u) => u.id));

    const first = users.slice(0, 3).map((u) => u.id);
    const s1 = wordsFor({ ...base, variant: V.need, stage: 2, attempts: masterAll(first) });
    expect(s1.pools.nouns).toHaveLength(T.FIRST_FILLERS + 2 * T.WORD_BATCH);
    expect(s1.learning).toEqual(users.slice(3, 6).map((u) => u.id));

    const all = users.map((u) => u.id);
    const s2 = wordsFor({ ...base, variant: V.need, stage: 2, attempts: masterAll(all) });
    expect(s2.pools.nouns).toHaveLength(T.FIRST_FILLERS + users.length);
    expect(s2.learning).toEqual([]);
  });

  it('этап 3+: все подходящие — и контент, и свои слова; глаголы — в глагольный слот', () => {
    const verbs = [item('run', { slotTags: ['verb_phrase'] })];
    const s = wordsFor({ ...base, userWords: [...users, ...verbs], variant: V.wantTo, stage: 3 });
    expect(s.pools.nouns).toEqual([]);
    expect(s.pools.verbs.map((f) => f.verb)).toContain('run');
    expect(s.pools.verbs).toHaveLength(7);
    expect(wordsFor({ ...base, variant: V.need, stage: 4 }).pools.nouns).toHaveLength(6 + 7);
  });
});
