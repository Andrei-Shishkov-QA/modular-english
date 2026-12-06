import { createEmptyCard, fsrs, generatorParameters, type Card, type Grade } from 'ts-fsrs';

/**
 * Обёртка над ts-fsrs (C-04). Наружу — только простые числа (даты в мс),
 * чтобы запись знания была обычным JSON и одинаково жила в базе и в бэкапе.
 *
 * «Размытие» интервалов (fuzz) выключено: оно случайное, а знание должно
 * пересчитываться из журнала ровно так же (C-76).
 */

export type Rating = 1 | 2 | 3 | 4;

/** FSRS-состояние элемента. state: 0 — новое, 1 — изучается, 2 — повторение, 3 — переучивается. */
export interface FsrsState {
  due: number;
  stability: number;
  difficulty: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  state: 0 | 1 | 2 | 3;
  lastReviewAt: number | null;
}

const scheduler = fsrs(generatorParameters({ enable_fuzz: false }));

function toCard(f: FsrsState): Card {
  const card = createEmptyCard(new Date(f.due));
  return {
    ...card,
    due: new Date(f.due),
    stability: f.stability,
    difficulty: f.difficulty,
    scheduled_days: f.scheduledDays,
    learning_steps: f.learningSteps,
    reps: f.reps,
    lapses: f.lapses,
    state: f.state,
    ...(f.lastReviewAt === null ? {} : { last_review: new Date(f.lastReviewAt) }),
  } as Card;
}

function fromCard(c: Card): FsrsState {
  return {
    due: c.due.getTime(),
    stability: c.stability,
    difficulty: c.difficulty,
    scheduledDays: c.scheduled_days,
    learningSteps: c.learning_steps,
    reps: c.reps,
    lapses: c.lapses,
    state: c.state as FsrsState['state'],
    lastReviewAt: c.last_review ? c.last_review.getTime() : null,
  };
}

/** Новое, ещё не повторявшееся состояние: повторить сразу. */
export function emptyFsrs(at: number): FsrsState {
  return fromCard(createEmptyCard(new Date(at)));
}

/** Применить одну оценку в момент `at`. */
export function review(prev: FsrsState, rating: Rating, at: number): FsrsState {
  return fromCard(scheduler.next(toCard(prev), new Date(at), rating as Grade).card);
}
