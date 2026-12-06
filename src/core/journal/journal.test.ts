import { beforeEach, describe, expect, it } from 'vitest';
import { createFakeServices, type FakeServices } from '@services/fake';
import { openCore, type Core } from '../core';
import type { AttemptInput } from './journal';
import { attemptInput } from './attempt-fixture';
import { FAST_MS, rateAttempt, TARGET_MS } from './rating';

let svc: FakeServices;
let core: Core;
beforeEach(async () => {
  svc = createFakeServices();
  core = await openCore(svc, { appVersion: '0.0.2' });
});

describe('правило оценки FSRS', () => {
  it.each([
    ['wrong', 500, 1],
    ['skipped', 500, 1],
    ['correct', FAST_MS, 4],
    ['correct', FAST_MS + 1, 3],
    ['correct', TARGET_MS, 3],
    ['correct', TARGET_MS + 1, 2],
  ] as const)('%s за %i мс → %i', (result, ms, rating) => {
    expect(rateAttempt(result, ms)).toBe(rating);
  });
});

describe('журнал попыток', () => {
  it('без активной сессии записать нельзя', async () => {
    await expect(core.forUser('u1').journal.record(attemptInput())).rejects.toThrow('сессии');
  });

  it('время до ответа обязательно', async () => {
    const u = core.forUser('u1');
    await u.sessions.start('constructions');
    for (const responseMs of [NaN, -1, Infinity]) {
      await expect(u.journal.record(attemptInput({ responseMs }))).rejects.toThrow('Время');
    }
  });

  it('пишет попытку: ядро ставит id, userId, сессию, оценку, время и версии; знание обновляется', async () => {
    const u = core.forUser('u1');
    const session = await u.sessions.start('constructions');
    svc.clock.advance(5000);
    const { attempt, knowledge } = await u.journal.record(attemptInput({ responseMs: 1200 }));
    expect(attempt).toMatchObject({
      userId: 'u1',
      sessionId: session.id,
      deviceId: core.deviceId,
      rating: 4,
      answeredAt: svc.clock.now(),
      appVersion: '0.0.2',
      contentVersion: '',
    });
    expect(knowledge).toMatchObject({
      userId: 'u1',
      itemRef: attempt.itemRef,
      itemSource: 'content',
      lastAttemptId: attempt.id,
    });
    expect(knowledge.fsrs.reps).toBe(1);
    expect(knowledge.fsrs.due).toBeGreaterThan(svc.clock.now());
    expect(await u.knowledge.get(attempt.itemRef)).toEqual(knowledge);
  });

  it('неверные поля от модуля отклоняются, в журнал ничего не попадает', async () => {
    const u = core.forUser('u1');
    await u.sessions.start('constructions');
    const bad = { ...attemptInput(), level: 7 } as unknown as AttemptInput;
    await expect(u.journal.record(bad)).rejects.toThrow();
    expect(await u.journal.list()).toEqual([]);
  });

  it('seen: фраза была или нет (C-41); list — новые первыми; bySession', async () => {
    const u = core.forUser('u1');
    const s = await u.sessions.start('constructions');
    await u.journal.record(attemptInput({ promptKey: 'a' }));
    svc.clock.advance(1000);
    await u.journal.record(attemptInput({ promptKey: 'b', contentVersion: '1.0.0' }));
    expect(await u.journal.seen('a')).toBe(true);
    expect(await u.journal.seen('c')).toBe(false);
    const list = await u.journal.list();
    expect(list.map((a) => a.promptKey)).toEqual(['b', 'a']);
    expect(list[0]?.contentVersion).toBe('1.0.0');
    expect(await u.journal.list({ limit: 1 })).toHaveLength(1);
    expect(await u.journal.bySession(s.id)).toHaveLength(2);
  });

  it('два профиля на одном устройстве не видят данных друг друга (ADR-0008)', async () => {
    const a = core.forUser('alice');
    const b = core.forUser('bob');
    const s = await a.sessions.start('constructions');
    await a.journal.record(attemptInput({ promptKey: 'x' }));
    expect(await b.journal.seen('x')).toBe(false);
    expect(await b.journal.list()).toEqual([]);
    expect(await b.journal.bySession(s.id)).toEqual([]);
    expect(await b.knowledge.due({ now: svc.clock.now() + 1e10 })).toEqual([]);
    expect((await b.counts()).attempts).toBe(0);
    expect((await a.counts()).attempts).toBe(1);
    expect(core.forUser('alice')).toBe(a);
  });
});
