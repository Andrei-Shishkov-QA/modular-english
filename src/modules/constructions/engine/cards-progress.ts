import type { Card, Construction } from '../content-schema.ts';
import { median, type AttemptLike } from './stages.ts';
import { CARDS } from './thresholds.ts';

/**
 * Этапы карточек (ADR-0023). Этап НЕ хранится: он вычисляется из журнала попыток.
 * 1 на слух → 2 по-русски → 3 по-английски → 4 вперемешку, быстро → 5 выучена.
 * Переход — когда «знаю» у доли PASS_SHARE карточек (последний ответ в направлении этапа).
 */

export type Direction = 'listen' | 'en-ru' | 'ru-en';
export const DIRECTIONS: readonly Direction[] = ['listen', 'en-ru', 'ru-en'];
export type CardStage = 1 | 2 | 3 | 4 | 5;

/** Механика в журнале = этап. Повтор по FSRS в чужом направлении — отдельная механика. */
export const CARD_MECHANIC = {
  1: 'cards-listen',
  2: 'cards-en-ru',
  3: 'cards-ru-en',
  4: 'cards-mix',
} as const;
export const CARDS_REVIEW = 'cards-review';
export const CARDS_KNOW = 'cards-know';
export type CardMechanic =
  (typeof CARD_MECHANIC)[keyof typeof CARD_MECHANIC] | typeof CARDS_REVIEW | typeof CARDS_KNOW;

/** Направление этапа 1–3; у 4 и 5 — любое. */
export const stageDirection = (stage: CardStage): Direction | null =>
  stage <= 3 ? (DIRECTIONS[stage - 1] as Direction) : null;

/** Ссылка в журнале и знании: каждая карточка × направление — своя единица повторения. */
export const cardRef = (cardId: string, dir: Direction) => `constructions:card:${cardId}:${dir}`;

export function parseCardRef(ref: string): { cardId: string; dir: Direction } | null {
  const m = /^constructions:card:(.+):(listen|en-ru|ru-en)$/.exec(ref);
  return m ? { cardId: m[1] as string, dir: m[2] as Direction } : null;
}

export const isCardAttempt = (a: AttemptLike) => a.itemRef.startsWith('constructions:card:');

interface Latest {
  ok: boolean;
  ms: number;
}

const passed = (latest: ReadonlyMap<string, Latest>, total: number, fast: boolean) => {
  const known = [...latest.values()].filter((l) => l.ok);
  if (known.length < Math.ceil(total * CARDS.PASS_SHARE)) return false;
  return !fast || (median(known.map((l) => l.ms)) ?? Infinity) <= CARDS.MIX_MEDIAN_MS;
};

/** Моменты пройденного «Я это знаю» (по занятиям): ≥ PASS_SHARE «знаю» и быстро. */
export function cardKnowBoosts(attempts: readonly AttemptLike[]): number[] {
  const bySession = new Map<string, AttemptLike[]>();
  for (const a of attempts) {
    if (a.mechanicId !== CARDS_KNOW) continue;
    bySession.set(a.sessionId, [...(bySession.get(a.sessionId) ?? []), a]);
  }
  const out: number[] = [];
  for (const xs of bySession.values()) {
    const ok = xs.filter((a) => a.result === 'correct');
    const fast = (median(ok.map((a) => a.responseMs)) ?? Infinity) <= CARDS.KNOW_MEDIAN_MS;
    if (xs.length >= CARDS.KNOW_TEST && ok.length >= xs.length * CARDS.PASS_SHARE && fast) {
      out.push(Math.max(...xs.map((a) => a.answeredAt)));
    }
  }
  return out.sort((a, b) => a - b);
}

export interface CardStageInfo {
  stage: CardStage;
  /** Карточек с «знаю» на текущем этапе (последний ответ). */
  known: number;
  /** Последний ответ по карточке на текущем этапе: true — знаю. */
  latest: ReadonlyMap<string, boolean>;
  /** Были ли ответы по карточкам этой конструкции. */
  started: boolean;
}

/** Этап конструкции: «проигрываем» попытки её карточек по времени. */
export function cardStageOf(
  cards: readonly Card[],
  attempts: readonly AttemptLike[],
): CardStageInfo {
  const ids = new Set(cards.map((c) => c.id));
  const mine = attempts.filter((a) => {
    const r = parseCardRef(a.itemRef);
    return r !== null && ids.has(r.cardId);
  });
  const boosts = cardKnowBoosts(mine);
  let stage: CardStage = 1;
  let latest = new Map<string, Latest>();
  let b = 0;
  const jump = () => {
    stage = 4;
    latest = new Map();
  };
  for (const a of mine) {
    while (b < boosts.length && (boosts[b] as number) <= a.answeredAt) {
      if (stage < 4) jump();
      b++;
    }
    if (stage === 5 || a.mechanicId !== CARD_MECHANIC[stage]) continue;
    const id = parseCardRef(a.itemRef)?.cardId as string;
    latest.set(id, { ok: a.result === 'correct', ms: a.responseMs });
    if (passed(latest, cards.length, stage === 4)) {
      stage = (stage + 1) as CardStage;
      latest = new Map();
    }
  }
  if (b < boosts.length && stage < 4) jump();
  const flat = new Map([...latest].map(([id, l]) => [id, l.ok]));
  return {
    stage,
    known: [...flat.values()].filter(Boolean).length,
    latest: flat,
    started: mine.length > 0,
  };
}

export interface CardsProgress {
  construction: Construction;
  cards: readonly Card[];
  info: CardStageInfo;
  /** Закрыта: предыдущая (с карточками) ещё не прошла этап 1. Открыть — «Я это знаю». */
  locked: boolean;
}

/** Сводка по конструкциям в порядке изучения. Без карточек — не закрывает следующие. */
export function cardsOverview(
  constructions: readonly Construction[],
  cards: ReadonlyMap<string, readonly Card[]>,
  attempts: readonly AttemptLike[],
): CardsProgress[] {
  const own = attempts.filter(isCardAttempt);
  let prevReached = true;
  return constructions.map((c) => {
    const list = cards.get(c.id) ?? [];
    const info = cardStageOf(list, own);
    const locked = list.length > 0 && !prevReached && info.stage === 1;
    if (list.length > 0) prevReached = info.stage >= 2;
    return { construction: c, cards: list, info, locked };
  });
}

/** Доля пути: этапы 1–4 по 25%, внутри этапа — по «знаю». */
export function pathShare(p: CardsProgress): number {
  if (p.cards.length === 0) return 0;
  if (p.info.stage === 5) return 1;
  const inStage = Math.min(1, p.info.known / Math.ceil(p.cards.length * CARDS.PASS_SHARE));
  return (p.info.stage - 1 + inStage) / 4;
}

/** Сколько «знаю» нужно для перехода с этапа. */
export const needToPass = (cards: number) => Math.ceil(cards * CARDS.PASS_SHARE);
