import { describe, expect, it, vi } from 'vitest';
import { createFakeServices } from '@services/fake';
import { UUID_RE } from '@shared/uuid';
import { openCore } from './core';

describe('запуск ядра', () => {
  it('первый запуск: deviceId, просьба не стирать данные (C-73); второй — тот же deviceId, без просьбы', async () => {
    const svc = createFakeServices();
    const ask = vi.spyOn(svc.storage, 'requestPersistence');
    const first = await openCore(svc, { appVersion: '0.0.2' });
    expect(first.deviceId).toMatch(UUID_RE);
    expect(first.persistence).toEqual({ firstRun: true, persisted: true });
    expect(await first.deviceSettings.get('persistence')).toMatchObject({ granted: true });

    const second = await openCore(svc, { appVersion: '0.0.2' });
    expect(second.deviceId).toBe(first.deviceId);
    expect(second.persistence).toEqual({ firstRun: false, persisted: true });
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('newId — UUIDv7 по часам, разные и растущие', async () => {
    const svc = createFakeServices();
    const core = await openCore(svc, { appVersion: '0.0.2' });
    const a = core.newId();
    svc.clock.advance(1);
    const b = core.newId();
    expect(a).toMatch(UUID_RE);
    expect(b > a).toBe(true);
  });

  it('настройки: устройства и пользователя раздельно; в бэкап — только пользователя', async () => {
    const svc = createFakeServices();
    const core = await openCore(svc, { appVersion: '0.0.2' });
    const u = core.forUser('u1');
    await core.deviceSettings.set('voice', 'Daniel');
    await u.settings.set('sessionMinutes', 10);
    await core.forUser('u2').settings.set('sessionMinutes', 5);
    expect(await core.deviceSettings.get('voice')).toBe('Daniel');
    expect(await u.settings.get('sessionMinutes')).toBe(10);
    expect(await u.settings.get('voice')).toBeUndefined();
    const file = JSON.parse((await core.backup.export('u1')).text);
    expect(file.data.settings).toEqual([
      expect.objectContaining({ id: 'user:u1:sessionMinutes', scope: 'user', value: 10 }),
    ]);
    expect((await u.counts()).settings).toBe(1);
  });

  it('destroyAll стирает базу: следующий запуск — снова первый', async () => {
    const svc = createFakeServices();
    const core = await openCore(svc, { appVersion: '0.0.2' });
    await core.destroyAll();
    svc.clock.advance(1);
    const again = await openCore(svc, { appVersion: '0.0.2' });
    expect(again.persistence.firstRun).toBe(true);
    expect(again.deviceId).not.toBe(core.deviceId);
  });
});
