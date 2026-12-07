import type { Collocation, Subject, Variant } from '../content-schema.ts';
import {
  fromCollocation,
  fromLexicon,
  type LexiconLike,
  type NounFiller,
  type VerbFiller,
} from './fillers.ts';
import type { Pools } from './generate.ts';
import type { AttemptLike, Stage } from './stages.ts';
import { T } from './thresholds.ts';

/**
 * Очередь слов (ADR-0014 §3): этап 1 — firstFillers из контента; этап 2 — слова
 * пользователя порциями по 3, от простых к сложным; этап 3+ — все подходящие.
 * Простота без нейросети: слово проще фразы, короче проще, раньше добавлено — знакомее.
 * Новый импорт встаёт в конец очереди.
 */

/** Слово пользователя: поля записи словаря, нужные очереди (структурно — LexiconEntry). */
export interface QueueItem extends LexiconLike {
  kind: 'word' | 'phrase';
  /** Когда запись появилась в приложении: у одного импорта — одинаковое время. */
  createdAt: number;
  origin: { type: string; publishedAt?: string | undefined };
}

/** Порядок «от простого к сложному» внутри импорта; импорты — по времени. */
export function simplicityOrder(a: QueueItem, b: QueueItem): number {
  const pub = (i: QueueItem) => ('publishedAt' in i.origin ? (i.origin.publishedAt ?? '') : '');
  return (
    a.createdAt - b.createdAt ||
    (a.kind === b.kind ? 0 : a.kind === 'word' ? -1 : 1) ||
    a.enKey.length - b.enKey.length ||
    pub(a).localeCompare(pub(b)) ||
    a.enKey.localeCompare(b.enKey, 'en')
  );
}

/** Слово «освоено в конструкции»: столько быстрых верных ответов с ним (по lexiconRefs). */
export function masteredRefs(attempts: readonly AttemptLike[]): Set<string> {
  const hits = new Map<string, number>();
  for (const a of attempts) {
    if (a.result !== 'correct' || a.responseMs > T.WORD_MASTER_MS) continue;
    for (const ref of a.lexiconRefs) hits.set(ref, (hits.get(ref) ?? 0) + 1);
  }
  return new Set([...hits].filter(([, n]) => n >= T.WORD_MASTER_HITS).map(([r]) => r));
}

type Lex = NounFiller | VerbFiller;

function slotTypes(v: Variant): Set<string> {
  return new Set(Object.values(v.slots).map((s) => s.type));
}

function fits(f: Lex, types: ReadonlySet<string>): boolean {
  return types.has(f.kind === 'np' ? 'noun_phrase' : 'verb_phrase');
}

/** Словосочетания контента для разновидности: сначала firstFillers, иначе первые подходящие. */
function firstFillers(v: Variant, collocations: readonly Collocation[], types: Set<string>): Lex[] {
  const byId = new Map(collocations.map((c) => [c.id, c]));
  const named = (v.firstFillers ?? []).flatMap((id) => {
    const c = byId.get(id);
    return c ? fromCollocation(c) : [];
  });
  const pool = named.length > 0 ? named : collocations.flatMap(fromCollocation);
  return pool.filter((f) => fits(f, types)).slice(0, T.FIRST_FILLERS);
}

export interface WordSet {
  pools: Pools;
  /** Слова последней открытой порции, ещё не освоенные (их показывать как «новые»). */
  learning: string[];
}

export interface WordsInput {
  variant: Variant;
  stage: Stage;
  subjects: readonly Subject[];
  collocations: readonly Collocation[];
  /** Слова пользователя (выученные, с подходящими слотами) — из ctx.core.lexicon.find. */
  userWords: readonly QueueItem[];
  /** Попытки по всей конструкции — для «освоено в конструкции». */
  attempts: readonly AttemptLike[];
}

const split = (xs: readonly Lex[]) => ({
  nouns: xs.filter((f): f is NounFiller => f.kind === 'np'),
  verbs: xs.filter((f): f is VerbFiller => f.kind === 'vp'),
});

export function wordsFor(input: WordsInput): WordSet {
  const { variant, stage, subjects } = input;
  const types = slotTypes(variant);
  const empty = { pools: { subjects, nouns: [], verbs: [] }, learning: [] };
  if (stage === 0 || (!types.has('noun_phrase') && !types.has('verb_phrase'))) return empty;

  const queue = [...input.userWords]
    .sort(simplicityOrder)
    .flatMap((i) => fromLexicon(i).filter((f) => fits(f, types)));
  const first = firstFillers(variant, input.collocations, types);
  const base = first.length > 0 ? first : queue.slice(0, T.FIRST_FILLERS);
  if (stage === 1) return { pools: { subjects, ...split(base) }, learning: [] };

  if (stage >= 3) {
    const content = input.collocations.flatMap(fromCollocation).filter((f) => fits(f, types));
    return { pools: { subjects, ...split([...content, ...queue]) }, learning: [] };
  }

  const mastered = masteredRefs(input.attempts);
  const rest = queue.filter((f) => !base.some((b) => b.ref === f.ref));
  const open: Lex[] = [];
  let learning: string[] = [];
  for (let i = 0; i < rest.length; i += T.WORD_BATCH) {
    const batch = rest.slice(i, i + T.WORD_BATCH);
    open.push(...batch);
    learning = batch.map((f) => f.ref).filter((r) => !mastered.has(r));
    if (learning.length > 0) break;
  }
  return { pools: { subjects, ...split([...base, ...open]) }, learning };
}
