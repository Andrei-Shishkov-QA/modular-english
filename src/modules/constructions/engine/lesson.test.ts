import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { seededRandom } from '@ports/random';
import { createLesson, phaseOrder, type LessonInput, type Planned } from './lesson.ts';
import { frameOf, levelOf, markersOf, mechanicFor, tilesCorrect, tilesOf } from './mechanics.ts';
import { variantRef, type ConstructionsPack } from './pack.ts';
import type { AttemptLike } from './stages.ts';
import { COLLOCATIONS, cx, GRAMMAR, SUBJECTS, V } from './test-kit.ts';
import { LESSON, T } from './thresholds.ts';

const PACK: ConstructionsPack = {
  cards: new Map(),
  understand: new Map(),
  constructions: [
    cx('cx.want-to', [V.wantTo], { priority: 1 }),
    cx('cx.need', [V.need], { priority: 2 }),
    cx('cx.can', [V.can], { priority: 3 }),
    cx('cx.be-adj', [V.beReady], { priority: 4 }),
  ],
  collocations: COLLOCATIONS,
  subjects: SUBJECTS,
  grammar: GRAMMAR,
};

let at = 0;
function answer(p: Planned, result: AttemptLike['result'] = 'correct'): AttemptLike {
  return {
    itemRef: variantRef(p.variant.id),
    mechanicId: p.mechanic,
    sessionId: 's',
    modifiers: p.task.modifiers,
    lexiconRefs: p.task.lexiconRefs,
    result,
    responseMs: 1500,
    answeredAt: (at += 10_000),
  };
}

const lesson = (over: Partial<LessonInput> = {}) =>
  createLesson({
    pack: PACK,
    history: [],
    userWords: [],
    due: new Set(),
    mode: 'normal',
    random: seededRandom(7),
    seen: new Set(),
    ...over,
  });

/** Пройти разновидность до этапа 2 — как будто занятия уже были. */
const startedHistory = (variantId: string): AttemptLike[] =>
  (['', 'neg', 'q', 'past'] as const).flatMap((m) =>
    Array.from({ length: T.WINDOW }, () => ({
      itemRef: variantRef(variantId),
      mechanicId: 'slot',
      sessionId: 'old',
      modifiers: m ? [m] : [],
      lexiconRefs: [],
      result: 'correct' as const,
      responseMs: 2000,
      answeredAt: (at += 60_000),
    })),
  );

describe('части занятия', () => {
  it('обычное: разогрев → основной → новое; запасные — остальные', () => {
    expect(phaseOrder('normal', 0)).toEqual(['warmup', 'main', 'new']);
    expect(phaseOrder('normal', LESSON.WARMUP_END_MS)).toEqual(['main', 'new', 'warmup']);
    expect(phaseOrder('normal', LESSON.MAIN_END_MS)).toEqual(['new', 'main', 'warmup']);
  });
  it('короткое — новое только в запасе; «только повторение» — без нового', () => {
    expect(phaseOrder('short', 9e5)).toEqual(['warmup', 'main', 'new']);
    expect(phaseOrder('review', LESSON.MAIN_END_MS)).toEqual(['main', 'warmup']);
  });
});

describe('занятие', () => {
  it('первое занятие: знакомство с первой конструкцией (плитки), потом — она же подстановкой', () => {
    const l = lesson();
    const first = l.next(0);
    expect(first).toMatchObject({ intro: true, mechanic: 'tiles', phase: 'new' });
    expect(first?.construction.id).toBe('cx.want-to');
    expect(first?.task.modifiers).toEqual([]);
    l.record(first as Planned, answer(first as Planned));
    const second = l.next(30_000);
    expect(second).toMatchObject({ intro: false, mechanic: 'slot', phase: 'main' });
    expect(second?.construction.id).toBe('cx.want-to');
    expect(l.tasks).toBe(1);
  });

  it('новое — не больше одного за занятие; «только повторение» — без нового вовсе', () => {
    const l = lesson();
    const intro = l.next(0) as Planned;
    l.record(intro, answer(intro));
    for (let i = 0; i < 10; i++) {
      const p = l.next(LESSON.MAIN_END_MS) as Planned;
      expect(p.intro).toBe(false);
      l.record(p, answer(p));
    }
    expect(lesson({ mode: 'review' }).next(0)).toBeNull();
  });

  it('разогрев — разновидности, которым пора по FSRS', () => {
    const history = startedHistory(V.need.id);
    const l = lesson({ history, due: new Set([variantRef(V.need.id)]) });
    const p = l.next(0);
    expect(p).toMatchObject({ phase: 'warmup' });
    expect(p?.variant.id).toBe(V.need.id);
  });

  it('основной блок: сначала блок по BLOCK заданий на конструкцию', () => {
    const history = [...startedHistory(V.wantTo.id), ...startedHistory(V.need.id)];
    const l = lesson({ history });
    const ids: string[] = [];
    for (let i = 0; i < LESSON.BLOCK * 2; i++) {
      const p = l.next(LESSON.WARMUP_END_MS) as Planned;
      ids.push(p.construction.id);
      l.record(p, answer(p));
    }
    expect(ids).toEqual([
      ...Array(LESSON.BLOCK).fill('cx.want-to'),
      ...Array(LESSON.BLOCK).fill('cx.need'),
    ]);
  });

  it('занятие на одну конструкцию: только она — и новая, и в работе', () => {
    const history = startedHistory(V.wantTo.id);
    const fresh = lesson({ history, mode: 'short', focus: 'cx.need' });
    const first = fresh.next(0) as Planned;
    expect(first).toMatchObject({ intro: true, phase: 'new' });
    expect(first.construction.id).toBe('cx.need');
    fresh.record(first, answer(first));
    for (let i = 0; i < 6; i++) {
      const p = fresh.next(60_000) as Planned;
      expect(p.construction.id).toBe('cx.need');
      fresh.record(p, answer(p));
    }
    const started = lesson({ history, mode: 'short', focus: 'cx.want-to' });
    for (let i = 0; i < 6; i++) {
      const p = started.next(60_000) as Planned;
      expect(p.construction.id).toBe('cx.want-to');
      started.record(p, answer(p));
    }
  });

  it('ошибка → та же разновидность через 2–3 задания, с другим словом', () => {
    const history = [...startedHistory(V.wantTo.id), ...startedHistory(V.need.id)];
    const l = lesson({ history });
    const failed = l.next(LESSON.WARMUP_END_MS) as Planned;
    l.record(failed, answer(failed, 'wrong'));
    const after: Planned[] = [];
    for (let i = 0; i < 4; i++) {
      const p = l.next(LESSON.WARMUP_END_MS) as Planned;
      after.push(p);
      l.record(p, answer(p));
    }
    const k = after.findIndex((p) => p.retry);
    expect(k === 2 || k === 3).toBe(true);
    expect(after[k]?.variant.id).toBe(failed.variant.id);
    expect(after[k]?.task.lexiconRefs).not.toEqual(failed.task.lexiconRefs);
  });

  it('этапы пересчитываются по ходу: этап 2 — мутация, после 10 быстрых верных — перевод (этап 3)', () => {
    const l = lesson({ history: startedHistory(V.wantTo.id) });
    const mechs = new Set<string>();
    for (let i = 0; i < 12; i++) {
      const p = l.next(LESSON.WARMUP_END_MS) as Planned;
      mechs.add(p.mechanic);
      l.record(p, answer(p));
    }
    expect(mechs).toEqual(new Set(['slot', 'mutation', 'prompt']));
  });

  it('свои слова появляются на этапе 2 и помечаются как новые; «Не подходит» меняет набор', () => {
    const word = {
      id: 'w1',
      enKey: 'deadline',
      kind: 'word' as const,
      senses: [{ ru: 'срок' }],
      slotTags: ['noun_phrase'],
      createdAt: 1,
      origin: { type: 'duocards' },
    };
    const l = lesson({
      history: startedHistory(V.need.id),
      userWords: [word],
      random: seededRandom(2),
    });
    let withWord: Planned | null = null;
    for (let i = 0; i < 30 && !withWord; i++) {
      const p = l.next(LESSON.WARMUP_END_MS) as Planned;
      if (p.task.lexiconRefs.includes('w1')) withWord = p;
      else l.record(p, answer(p));
    }
    expect(withWord?.newWords).toEqual(['w1']);
    l.setUserWords([]);
    for (let i = 0; i < 10; i++) {
      const p = l.next(LESSON.WARMUP_END_MS) as Planned;
      expect(p.task.lexiconRefs).not.toContain('w1');
      l.record(p, answer(p));
    }
  });

  it('свойство: за занятие фраза не повторяется, задания всегда есть', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 ** 31 }), (seed) => {
        const l = lesson({ random: seededRandom(seed), history: startedHistory(V.wantTo.id) });
        const keys = new Set<string>();
        for (let i = 0; i < 40; i++) {
          const p = l.next(i * 15_000);
          if (!p || keys.has(p.task.promptKey)) return false;
          keys.add(p.task.promptKey);
          l.record(p, answer(p, i % 5 === 0 ? 'wrong' : 'correct'));
        }
        return true;
      }),
      { numRuns: 50 },
    );
  });
});

describe('механики', () => {
  it('механика по этапу и уровень сложности', () => {
    expect(mechanicFor(0, [], 0)).toBe('tiles');
    expect(mechanicFor(1, ['neg'], 1)).toBe('slot');
    expect([mechanicFor(2, ['q'], 0), mechanicFor(2, ['q'], 1), mechanicFor(2, [], 1)]).toEqual([
      'slot',
      'mutation',
      'slot',
    ]);
    expect(mechanicFor(3, [], 0)).toBe('prompt');
    expect([levelOf('tiles', 0), levelOf('slot', 1), levelOf('mutation', 2)]).toEqual([1, 2, 3]);
    expect([levelOf('prompt', 2), levelOf('prompt', 3)]).toEqual([2, 3]);
  });

  it('рамка подстановки, маркеры, плитки', () => {
    expect(frameOf(V.wantTo)).toBe('___ [want] to ___');
    expect(markersOf(['past', 'neg'], GRAMMAR.modifiers)).toEqual(['[YESTERDAY]', '[−]']);
    expect(tilesOf("Don't you want to go home?")).toEqual([
      "Don't",
      'you',
      'want',
      'to',
      'go',
      'home',
    ]);
    expect(tilesCorrect(['i', 'want', 'to', 'go'], 'I want to go.')).toBe(true);
    expect(tilesCorrect(['want', 'I', 'to', 'go'], 'I want to go.')).toBe(false);
    expect(tilesCorrect(['I', 'want'], 'I want to go.')).toBe(false);
  });
});
