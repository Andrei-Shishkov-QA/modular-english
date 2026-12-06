import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createFakeServices } from '@services/fake';
import { openCore } from '../core';
import { attemptInput } from '../journal/attempt-fixture';
import type { KnowledgeRecord } from '../storage/records';
import { STORES } from '../storage/schema';
import { emptyFsrs, review } from './fsrs';
import { itemSourceOf } from './knowledge';

async function setup() {
  const svc = createFakeServices();
  const core = await openCore(svc, { appVersion: '0.0.2' });
  const u = core.forUser('u1');
  await u.sessions.start('constructions');
  return { svc, core, u };
}

describe('FSRS-обёртка', () => {
  it('новое состояние: повторить сразу; оценки двигают срок по-разному', () => {
    const t = Date.UTC(2026, 11, 6);
    const f = emptyFsrs(t);
    expect(f).toMatchObject({ due: t, reps: 0, state: 0, lastReviewAt: null });
    const again = review(f, 1, t);
    const easy = review(f, 4, t);
    expect(easy.due).toBeGreaterThan(again.due);
    expect(easy.lastReviewAt).toBe(t);
    const later = review(easy, 3, easy.due);
    expect(later.reps).toBe(2);
  });

  it('itemRef контента — с префиксом модуля, слово — UUID', () => {
    expect(itemSourceOf('constructions:cx.want-to.base')).toBe('content');
    expect(itemSourceOf('0193a000-0000-7000-8000-000000000001')).toBe('lexicon');
  });
});

describe('знание', () => {
  it('introduce: новое, повторить сразу; повторный вызов не меняет запись', async () => {
    const { svc, u } = await setup();
    const k = await u.knowledge.introduce('constructions:a');
    expect(k).toMatchObject({ status: 'new', lastAttemptId: null, itemSource: 'content' });
    svc.clock.advance(1000);
    expect(await u.knowledge.introduce('constructions:a')).toEqual(k);
  });

  it('due: только наступившие, самые просроченные первыми, без приостановленных, limit', async () => {
    const { svc, core, u } = await setup();
    await u.knowledge.introduce('c:b');
    svc.clock.advance(1);
    await u.knowledge.introduce('c:a');
    await u.knowledge.introduce('c:s');
    await svc.storage.transaction([STORES.knowledge], 'readwrite', async (tx) => {
      const s = (await tx.get<KnowledgeRecord>(STORES.knowledge, ['u1', 'c:s'])) as KnowledgeRecord;
      await tx.put(STORES.knowledge, { ...s, status: 'suspended' });
    });
    expect((await u.knowledge.due()).map((k) => k.itemRef)).toEqual(['c:b', 'c:a']);
    expect(await u.knowledge.due({ limit: 1 })).toHaveLength(1);
    expect(await u.knowledge.due({ now: 0 })).toEqual([]);
    expect(core.deviceId).toBeTruthy();
  });

  it('статусы: ошибка → изучается, уверенные ответы → повторение', async () => {
    const { svc, u } = await setup();
    const r1 = await u.journal.record(attemptInput({ itemRef: 'c:x', result: 'wrong' }));
    expect(r1.knowledge.status).toBe('learning');
    let k = r1.knowledge;
    for (let i = 0; i < 4; i++) {
      svc.clock.advance(Math.max(0, k.fsrs.due - svc.clock.now()));
      k = (await u.journal.record(attemptInput({ itemRef: 'c:x', responseMs: 1000 }))).knowledge;
    }
    expect(k.status).toBe('review');
  });

  it('пересчёт из журнала = то, что получилось при записи (C-76), приостановка сохраняется', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.record({
            item: fc.constantFrom('c:a', 'c:b', '0193a000-0000-7000-8000-00000000000a'),
            result: fc.constantFrom('correct', 'wrong', 'skipped'),
            responseMs: fc.integer({ min: 0, max: 8000 }),
            gapMs: fc.integer({ min: 0, max: 5 * 24 * 3600_000 }),
          }),
          { maxLength: 25 },
        ),
        async (steps) => {
          const { svc, u } = await setup();
          await u.knowledge.introduce('c:b');
          for (const s of steps) {
            svc.clock.advance(s.gapMs);
            await u.journal.record(
              attemptInput({
                itemRef: s.item,
                result: s.result as 'correct',
                responseMs: s.responseMs,
              }),
            );
          }
          const all = () => svc.storage.query<KnowledgeRecord>(STORES.knowledge, null);
          const before = await all();
          await svc.storage.transaction([STORES.knowledge], 'readwrite', async (tx) => {
            for (const k of before.filter((x) => x.lastAttemptId !== null)) {
              await tx.put(STORES.knowledge, { ...k, fsrs: emptyFsrs(0), status: 'new' });
            }
          });
          await u.knowledge.rebuild();
          expect(await all()).toEqual(before);
        },
      ),
      { numRuns: 40 },
    );
  });

  it('пересчёт: приостановленное остаётся приостановленным', async () => {
    const { svc, u } = await setup();
    await u.knowledge.introduce('c:s');
    await svc.storage.transaction([STORES.knowledge], 'readwrite', async (tx) => {
      const s = (await tx.get<KnowledgeRecord>(STORES.knowledge, ['u1', 'c:s'])) as KnowledgeRecord;
      await tx.put(STORES.knowledge, { ...s, status: 'suspended' });
    });
    await u.journal.record(attemptInput({ itemRef: 'c:s' }));
    expect(await u.knowledge.rebuild()).toBe(1);
    expect((await u.knowledge.get('c:s'))?.status).toBe('suspended');
  });
});
