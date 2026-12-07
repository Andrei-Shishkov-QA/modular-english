import type { Modifier } from '../content-schema.ts';
import { modifierSets } from './assemble.ts';
import { T } from './thresholds.ts';

/**
 * Этапы освоения разновидности (ADR-0014 §2). Этап НЕ хранится: он вычисляется
 * «проигрыванием» журнала попыток по времени — как если бы пользователь занимался заново.
 *
 * 0 знакомство → 1 форма (модификаторы по одному) → 2 расширение → 3 автоматизм → 4 поддержание.
 * Из 4 при ошибках или падении скорости — обратно в 2.
 */

export type Stage = 0 | 1 | 2 | 3 | 4;

/** Минимум полей попытки, нужный для этапов (структурно совместим с Attempt из журнала). */
export interface AttemptLike {
  itemRef: string;
  mechanicId: string;
  sessionId: string;
  modifiers: readonly string[];
  lexiconRefs: readonly string[];
  result: 'correct' | 'wrong' | 'skipped';
  responseMs: number;
  answeredAt: number;
}

/** Шаг этапа «Форма»: '' — утверждение, затем −, ?, прошедшее (только допустимые). */
export type FormStep = '' | Modifier;

export interface StageInfo {
  stage: Stage;
  /** Этап 1: какой модификатор отрабатывается сейчас. */
  step: FormStep | null;
  attempts: number;
  /** Медиана времени до ответа по последним верным ответам, мс (null — нет данных). */
  medianMs: number | null;
  /** Этап 3: сколько «хороших» дней уже есть. */
  goodDays: number;
}

const ok = (a: AttemptLike) => a.result === 'correct';

export function median(xs: readonly number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? (s[mid] as number) : ((s[mid - 1] as number) + (s[mid] as number)) / 2;
}

const correctMedian = (xs: readonly AttemptLike[]) =>
  median(xs.filter(ok).map((a) => a.responseMs));

const accuracy = (xs: readonly AttemptLike[]) =>
  xs.length === 0 ? 0 : xs.filter(ok).length / xs.length;

/** Последние WINDOW попыток прошли порог точности. */
function windowPassed(xs: readonly AttemptLike[]): boolean {
  if (xs.length < T.WINDOW) return false;
  return accuracy(xs.slice(-T.WINDOW)) >= T.ACCURACY;
}

export function formSteps(allowed: readonly Modifier[]): FormStep[] {
  return ['', ...(['neg', 'q', 'past'] as const).filter((m) => allowed.includes(m))];
}

/** Ключ дня по местному времени: смещение пояса в минутах (+240 для Еревана). */
export function dayKey(ms: number, tzOffsetMin: number): number {
  return Math.floor((ms + tzOffsetMin * 60_000) / 86_400_000);
}

export interface StageOptions {
  /** Допустимые модификаторы разновидности. */
  modifiers: readonly Modifier[];
  /** Моменты пройденного теста «Я это знаю» по конструкции → сразу этап 3. */
  boosts?: readonly number[];
  tzOffsetMin?: number;
}

/** Попытки этой разновидности, отсортированные по времени. */
export function stageOf(attempts: readonly AttemptLike[], opts: StageOptions): StageInfo {
  const steps = formSteps(opts.modifiers);
  const tz = opts.tzOffsetMin ?? 0;
  const boosts = [...(opts.boosts ?? [])].sort((a, b) => a - b);
  const byStep = new Map<FormStep, AttemptLike[]>(steps.map((s) => [s, []]));
  const all: AttemptLike[] = [];
  const st: { stage: Stage } = { stage: 0 };
  let days = new Map<number, AttemptLike[]>();
  let sinceMaintain: AttemptLike[] = [];
  let sinceExpand: AttemptLike[] = [];

  const goodDays = () =>
    [...days.values()].filter(
      (d) =>
        d.length >= T.DAY_MIN_ATTEMPTS &&
        accuracy(d) >= T.ACCURACY &&
        (correctMedian(d) ?? Infinity) <= T.AUTO_MEDIAN_MS,
    ).length;
  const stepsPassed = () => steps.every((s) => windowPassed(byStep.get(s) ?? []));
  const enterAuto = () => {
    st.stage = 3;
    days = new Map();
  };

  let b = 0;
  for (const a of attempts) {
    while (b < boosts.length && (boosts[b] as number) <= a.answeredAt) {
      if (st.stage < 3) enterAuto();
      b++;
    }
    all.push(a);
    if (a.modifiers.length === 0) byStep.get('')?.push(a);
    for (const m of a.modifiers) byStep.get(m as FormStep)?.push(a);
    if (st.stage === 0) st.stage = 1;
    if (st.stage === 1 && stepsPassed()) {
      st.stage = 2; // эта попытка закрыла «Форму»; расширение считается со следующей
      sinceExpand = [];
      continue;
    }
    if (st.stage === 2) {
      sinceExpand.push(a);
      const recent = sinceExpand.slice(-T.EXPAND_RECENT);
      const fast = (correctMedian(recent) ?? Infinity) <= T.EXPAND_MEDIAN_MS;
      const enough = recent.length >= T.EXPAND_RECENT;
      if (enough && stepsPassed() && accuracy(recent) >= T.ACCURACY && fast) enterAuto();
      continue; // попытка перехода не засчитывается в дни автоматизма
    }
    if (st.stage === 3) {
      const d = dayKey(a.answeredAt, tz);
      days.set(d, [...(days.get(d) ?? []), a]);
      if (goodDays() >= T.AUTO_DAYS) {
        st.stage = 4;
        sinceMaintain = [];
      }
    } else if (st.stage === 4) {
      sinceMaintain.push(a);
      const last = sinceMaintain.slice(-T.WINDOW);
      const slow = (correctMedian(last) ?? Infinity) > T.REGRESS_MEDIAN_MS;
      if (last.length >= T.WINDOW && (accuracy(last) < T.ACCURACY || slow)) {
        st.stage = 2;
        sinceExpand = [];
      }
    }
  }
  if (b < boosts.length && st.stage < 3) enterAuto();

  const step =
    st.stage === 1 ? (steps.find((s) => !windowPassed(byStep.get(s) ?? [])) ?? null) : null;
  return {
    stage: st.stage,
    step,
    attempts: all.length,
    medianMs: correctMedian(all.slice(-T.EXPAND_RECENT)),
    goodDays: st.stage === 3 ? goodDays() : 0,
  };
}

/** Какие наборы модификаторов давать на этапе (ADR-0014: «за раз меняется что-то одно»). */
export function modifierSetsFor(info: StageInfo, allowed: readonly Modifier[]): Modifier[][] {
  if (info.stage <= 1) return [info.step ? [info.step] : []];
  return modifierSets(allowed);
}

export const KNOW_TEST = 'know-test';

/**
 * Моменты пройденного теста «Я это знаю» (ADR-0014 §5): попытки механики know-test
 * по конструкции, сгруппированные по занятию; ≥ ACCURACY и медиана ≤ EXPAND_MEDIAN_MS.
 */
export function knowTestBoosts(attempts: readonly AttemptLike[]): number[] {
  const bySession = new Map<string, AttemptLike[]>();
  for (const a of attempts) {
    if (a.mechanicId !== KNOW_TEST) continue;
    bySession.set(a.sessionId, [...(bySession.get(a.sessionId) ?? []), a]);
  }
  const out: number[] = [];
  for (const xs of bySession.values()) {
    const passed =
      xs.length >= T.KNOW_TEST_TASKS &&
      accuracy(xs) >= T.ACCURACY &&
      (correctMedian(xs) ?? Infinity) <= T.EXPAND_MEDIAN_MS;
    if (passed) out.push(Math.max(...xs.map((a) => a.answeredAt)));
  }
  return out.sort((a, b) => a - b);
}
