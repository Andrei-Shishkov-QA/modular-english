import { describe, expect, it } from 'vitest';
import { createFakeServices } from '@services/fake';
import { openCore } from '../core';
import type { SessionRecord } from '../storage/records';
import { STORES } from '../storage/schema';
import { EXTEND_MS, PLANNED_MS } from './sessions';

async function setup(seed = 42) {
  const svc = createFakeServices({ seed });
  const core = await openCore(svc, { appVersion: '0.0.2' });
  return { svc, core, s: core.forUser('u1').sessions };
}

describe('сессии', () => {
  it('start: активная сессия, 10 минут, зерно случайности; одно зерно устройства — одни и те же зёрна сессий', async () => {
    const a = await setup(7);
    const b = await setup(7);
    const sa = await a.s.start('constructions');
    const sb = await b.s.start('constructions');
    expect(sa).toMatchObject({
      status: 'active',
      plannedMs: PLANNED_MS.normal,
      extendedMs: 0,
      mode: 'normal',
      endedAt: null,
      userId: 'u1',
      appVersion: '0.0.2',
    });
    expect(sa.seed).toBe(sb.seed);
    expect(a.s.current()).toEqual(sa);
    expect(await a.svc.storage.get(STORES.sessions, sa.id)).toEqual(sa);
  });

  it('на 10-й минуте ядро сообщает «время вышло»; «ещё 3 минуты» переносит стоп', async () => {
    const { svc, s } = await setup();
    let up = 0;
    await s.start('constructions', { onTimeUp: () => up++ });
    svc.clock.advance(PLANNED_MS.normal - 1);
    expect(up).toBe(0);
    expect(s.timeLeftMs()).toBe(1);
    await s.extend();
    svc.clock.advance(EXTEND_MS);
    expect(up).toBe(0);
    svc.clock.advance(1);
    expect(up).toBe(1);
    expect(s.current()?.extendedMs).toBe(EXTEND_MS);
    expect(s.timeLeftMs()).toBe(0);
  });

  it('короткий режим — 5 минут', async () => {
    const { svc, s } = await setup();
    let up = false;
    await s.start('constructions', { mode: 'short', onTimeUp: () => (up = true) });
    svc.clock.advance(PLANNED_MS.short);
    expect(up).toBe(true);
  });

  it('finish закрывает сессию и отменяет таймер; без сессии extend — ошибка', async () => {
    const { svc, s } = await setup();
    let up = false;
    await s.start('constructions', { onTimeUp: () => (up = true) });
    svc.clock.advance(1000);
    const done = await s.finish();
    expect(done).toMatchObject({ status: 'finished', endedAt: svc.clock.now() });
    svc.clock.advance(PLANNED_MS.normal);
    expect(up).toBe(false);
    expect(s.current()).toBeNull();
    expect(s.timeLeftMs()).toBe(0);
    expect(await s.finish()).toBeNull();
    await expect(s.extend()).rejects.toThrow('Нет активной');
  });

  it('новая сессия бросает предыдущую; abandon; брошенные после перезапуска помечаются', async () => {
    const { svc, core, s } = await setup();
    const first = await s.start('constructions');
    await s.start('constructions');
    expect((await svc.storage.get<SessionRecord>(STORES.sessions, first.id))?.status).toBe(
      'abandoned',
    );
    expect((await s.abandon())?.status).toBe('abandoned');

    await s.start('constructions');
    // «Перезапуск приложения»: новое ядро на той же базе ничего не знает о текущей сессии.
    const again = await openCore(svc, { appVersion: '0.0.2' });
    const s2 = again.forUser('u1').sessions;
    expect(await s2.abandonStale()).toBe(1);
    expect(await s2.abandonStale()).toBe(0);
    const list = await s2.list();
    expect(list.every((x) => x.status !== 'active')).toBe(true);
    expect(list).toHaveLength(3);
    expect(await s2.list({ limit: 1 })).toHaveLength(1);
    expect(core.deviceId).toBe(again.deviceId);
  });
});
