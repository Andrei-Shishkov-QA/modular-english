import type { Random } from '@ports/random';
import type { Card, Construction } from '../content-schema.ts';
import type { LessonMode } from './lesson.ts';
import type { ConstructionsPack } from './pack.ts';
import type { AttemptLike } from './stages.ts';
import { CARDS } from './thresholds.ts';
import {
  CARD_MECHANIC,
  CARDS_REVIEW,
  DIRECTIONS,
  cardsOverview,
  parseCardRef,
  stageDirection,
  type CardMechanic,
  type CardStage,
  type CardsProgress,
  type Direction,
} from './cards-progress.ts';

/**
 * Занятие на карточках (ADR-0023): разогрев «пора повторить» (FSRS, ≤ WARMUP) →
 * карточки текущего этапа 1–2 конструкций по очереди. «Не знаю» → та же карточка через
 * 3–5 карточек. Этап пересчитывается после каждого ответа. Чистая логика.
 */

export interface CardsLessonInput {
  pack: ConstructionsPack;
  history: readonly AttemptLike[];
  /** itemRef карточек, которым пора на повторение по FSRS. */
  due: ReadonlySet<string>;
  mode: LessonMode;
  random: Random;
  /** Занятие на одну конструкцию (из её карточки). */
  focus?: string;
  /** Порция (ADR-0025): столько карточек, потом итог. Без неё — пока есть карточки. */
  portion?: number;
  /** «Повторение» по выбранным конструкциям (ADR-0025); без него — все. */
  scope?: ReadonlySet<string>;
  /** Продолжить с карточки, на которой вышли. */
  resume?: { cardId: string; dir: Direction };
  /** Сейчас, мс: после перерыва дольше BREAK_DAYS разогрев длиннее. */
  now?: number;
}

export interface CardItem {
  n: number;
  construction: Construction;
  card: Card;
  direction: Direction;
  /** Этап конструкции в момент показа. */
  stage: CardStage;
  mechanic: CardMechanic;
  retry: boolean;
}

export interface StageChange {
  construction: Construction;
  from: CardStage;
  to: CardStage;
}

export function createCardsLesson(input: CardsLessonInput) {
  const { pack, mode } = input;
  const random = input.random.fork('cards');
  const attempts: AttemptLike[] = [...input.history];
  let count = 0;
  const recent: string[] = [];
  /** Когда карточку показывали в этом занятии (номер) — чтобы крутить по кругу. */
  const shownAt = new Map<string, number>();
  /** Чья карточка была последней — конструкции чередуются. */
  let last: string | null = null;
  const retries: { item: CardItem; at: number }[] = [];
  const order = new Map(pack.constructions.map((c, i) => [c.id, i]));

  const progress = () => cardsOverview(pack.constructions, pack.cards, attempts);
  const byCard = new Map<string, Construction>();
  for (const c of pack.constructions) {
    for (const card of pack.cards.get(c.id) ?? []) byCard.set(card.id, c);
  }

  const inScope = (id: string) => !input.scope || input.scope.has(id);
  const warmup = random.shuffle(
    [...input.due].filter((r) => {
      const ref = parseCardRef(r);
      const c = ref && byCard.get(ref.cardId);
      return !!c && inScope(c.id) && (!input.focus || c.id === input.focus);
    }),
  );
  const lastAt = input.history.at(-1)?.answeredAt;
  const afterBreak =
    input.now !== undefined &&
    lastAt !== undefined &&
    input.now - lastAt > CARDS.BREAK_DAYS * 24 * 3600_000;
  const warmLimit = afterBreak ? CARDS.WARMUP_AFTER_BREAK : CARDS.WARMUP;
  let resume = input.resume ?? null;

  function make(
    p: CardsProgress,
    card: Card,
    direction: Direction | null,
    retry = false,
  ): CardItem {
    const stage = p.info.stage;
    const dir = direction ?? stageDirection(stage) ?? random.pick(DIRECTIONS);
    const own = stageDirection(stage);
    const mechanic: CardMechanic =
      stage === 5
        ? CARD_MECHANIC[4]
        : own === null || own === dir
          ? CARD_MECHANIC[stage]
          : CARDS_REVIEW;
    return { n: count, construction: p.construction, card, direction: dir, stage, mechanic, retry };
  }

  function fromWarmup(list: CardsProgress[]): CardItem | null {
    const limit = mode === 'review' ? Infinity : warmLimit;
    while (warmup.length > 0 && count < limit) {
      const ref = parseCardRef(warmup.shift() as string);
      const c = ref && byCard.get(ref.cardId);
      const p = c && list.find((x) => x.construction.id === c.id);
      const card = p?.cards.find((x) => x.id === ref?.cardId);
      if (p && card && !p.locked && !recent.includes(card.id)) return make(p, card, ref.dir);
    }
    return null;
  }

  /** Карточка этапа: сначала без ответа на этом этапе, потом «не знаю», потом давние. */
  function pickCard(p: CardsProgress): Card | null {
    const fresh = p.cards.filter((c) => !recent.includes(c.id));
    if (fresh.length === 0) return null;
    const rank = (c: Card) => {
      const l = p.info.latest.get(c.id);
      return l === undefined ? 0 : l ? 2 : 1;
    };
    const shuffled = random.shuffle(fresh);
    return (
      shuffled.sort(
        (a, b) => rank(a) - rank(b) || (shownAt.get(a.id) ?? -1) - (shownAt.get(b.id) ?? -1),
      )[0] ?? null
    );
  }

  function fromMain(list: CardsProgress[]): CardItem | null {
    const open = list.filter((p) => p.cards.length > 0 && !p.locked);
    let active = input.focus
      ? open.filter((p) => p.construction.id === input.focus)
      : open.filter((p) => p.info.stage <= 4).slice(0, CARDS.ACTIVE);
    // всё выучено — повторяем выученные вперемешку
    if (active.length === 0 && !input.focus) active = open.slice(0, CARDS.ACTIVE);
    const sorted = [...active].sort(
      (a, b) =>
        Number(a.construction.id === last) - Number(b.construction.id === last) ||
        (order.get(a.construction.id) ?? 0) - (order.get(b.construction.id) ?? 0),
    );
    for (const p of sorted) {
      const card = pickCard(p);
      if (card) return make(p, card, null);
    }
    return null;
  }

  /** Повторение: после «пора» — уже начатые конструкции, сначала «не знаю». */
  function fromReview(list: CardsProgress[]): CardItem | null {
    const open = list.filter(
      (p) => p.cards.length > 0 && !p.locked && p.info.started && inScope(p.construction.id),
    );
    const sorted = [...open].sort(
      (a, b) => Number(a.construction.id === last) - Number(b.construction.id === last),
    );
    for (const p of sorted) {
      const done = Math.min(3, p.info.refresh ? p.info.stage : p.info.stage - 1);
      const dirs = DIRECTIONS.slice(0, Math.max(1, done));
      const card = pickCard(p);
      if (card) return make(p, card, random.pick(dirs));
    }
    return null;
  }

  function fromResume(list: CardsProgress[]): CardItem | null {
    const r = resume;
    resume = null;
    const c = r && byCard.get(r.cardId);
    const p = c && list.find((x) => x.construction.id === c.id);
    const card = p?.cards.find((x) => x.id === r?.cardId);
    return p && card && r ? make(p, card, r.dir) : null;
  }

  return {
    /** Следующая карточка; null — больше нечего или порция кончилась (итог). */
    next(): CardItem | null {
      if (input.portion !== undefined && count >= input.portion) return null;
      const list = progress();
      const back = fromResume(list);
      if (back) return back;
      const due = retries.findIndex((r) => r.at <= count && !recent.includes(r.item.card.id));
      if (due >= 0) {
        const [r] = retries.splice(due, 1);
        const p = r && list.find((x) => x.construction.id === r.item.construction.id);
        if (p && r) return make(p, r.item.card, r.item.direction, true);
      }
      const warm = fromWarmup(list);
      if (warm) return warm;
      if (mode === 'review') return input.portion !== undefined ? fromReview(list) : null;
      return fromMain(list);
    },

    /** Учесть ответ: этап пересчитывается сразу. Вернёт смену этапа, если была. */
    record(item: CardItem, a: AttemptLike): StageChange | null {
      const before = progress().find((p) => p.construction.id === item.construction.id);
      attempts.push(a);
      count++;
      shownAt.set(item.card.id, count);
      recent.push(item.card.id);
      if (recent.length > CARDS.RECENT) recent.shift();
      const id = item.construction.id;
      last = id;
      if (a.result !== 'correct') {
        const [lo, hi] = CARDS.RETRY_AFTER;
        retries.push({ item, at: count + random.int(lo, hi) });
      }
      const after = progress().find((p) => p.construction.id === id);
      if (!before || !after || after.info.stage === before.info.stage) return null;
      return { construction: item.construction, from: before.info.stage, to: after.info.stage };
    },

    get count(): number {
      return count;
    },
  };
}

export type CardsLesson = ReturnType<typeof createCardsLesson>;
